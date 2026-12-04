package main

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"time"
)

const apiGatewayConsumer = "apigateway.googleapis.com"

type operation struct {
	Name  string `json:"name"`
	Done  bool   `json:"done"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

type actions struct {
	config Config
	api    GoogleAPI
	sleep  func(time.Duration)
}

// disableWorkloads scales Nest to zero, pauses the compactor, and disables
// API Gateway. There is no resume path; a human re-enables after review.
func (a actions) disableWorkloads(ctx context.Context) error {
	steps := []func(context.Context) error{a.disableNest, a.pauseCompactor, a.disableGateway}
	errs := make([]error, len(steps))
	var wg sync.WaitGroup
	for index, step := range steps {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs[index] = step(ctx)
		}()
	}
	wg.Wait()
	return errors.Join(errs...)
}

type runService struct {
	Scaling *struct {
		ScalingMode         string `json:"scalingMode"`
		ManualInstanceCount *int   `json:"manualInstanceCount"`
	} `json:"scaling"`
}

func (s runService) scaledToZero() bool {
	return s.Scaling != nil && s.Scaling.ScalingMode == "MANUAL" &&
		s.Scaling.ManualInstanceCount != nil && *s.Scaling.ManualInstanceCount == 0
}

func (a actions) disableNest(ctx context.Context) error {
	url := "https://run.googleapis.com/v2/" + a.config.NestAPIService
	var current runService
	if err := a.api.Do(ctx, http.MethodGet, url, nil, &current); err != nil {
		return err
	}
	if current.scaledToZero() {
		return nil
	}
	var op operation
	body := map[string]any{"scaling": map[string]any{"manualInstanceCount": 0}}
	if err := a.api.Do(ctx, http.MethodPatch, url+"?updateMask=scaling.manualInstanceCount", body, &op); err != nil {
		return err
	}
	if err := a.wait(ctx, "https://run.googleapis.com/v2/", op); err != nil {
		return err
	}
	var updated runService
	if err := a.api.Do(ctx, http.MethodGet, url, nil, &updated); err != nil {
		return err
	}
	if !updated.scaledToZero() {
		return errors.New("Cloud Run did not confirm scale-to-zero")
	}
	return nil
}

func (a actions) pauseCompactor(ctx context.Context) error {
	url := "https://cloudscheduler.googleapis.com/v1/" + a.config.WeeklyCompactorJob
	var job struct {
		State string `json:"state"`
	}
	if err := a.api.Do(ctx, http.MethodGet, url, nil, &job); err != nil {
		return err
	}
	if job.State == "PAUSED" {
		return nil
	}
	pauseErr := a.api.Do(ctx, http.MethodPost, url+":pause", map[string]any{}, nil)
	if err := a.api.Do(ctx, http.MethodGet, url, nil, &job); err != nil {
		return errors.Join(pauseErr, err)
	}
	if job.State != "PAUSED" {
		return errors.Join(pauseErr, errors.New("Cloud Scheduler did not confirm pause"))
	}
	return nil
}

func (a actions) disableGateway(ctx context.Context) error {
	url := "https://serviceusage.googleapis.com/v1/projects/" + a.config.Project + "/services/" + apiGatewayConsumer
	var service struct {
		State string `json:"state"`
	}
	if err := a.api.Do(ctx, http.MethodGet, url, nil, &service); err != nil {
		return err
	}
	if service.State == "DISABLED" {
		return nil
	}
	var op operation
	if err := a.api.Do(ctx, http.MethodPost, url+":disable", map[string]any{"disableDependentServices": false}, &op); err != nil {
		return err
	}
	if err := a.wait(ctx, "https://serviceusage.googleapis.com/v1/", op); err != nil {
		return err
	}
	if err := a.api.Do(ctx, http.MethodGet, url, nil, &service); err != nil {
		return err
	}
	if service.State != "DISABLED" {
		return errors.New("Service Usage did not confirm API Gateway disabled")
	}
	return nil
}

func (a actions) wait(ctx context.Context, base string, current operation) error {
	for attempt := 0; attempt < 20; attempt++ {
		if current.Done {
			if current.Error != nil {
				return errors.New("operation failed: " + current.Error.Message)
			}
			return nil
		}
		if current.Name == "" {
			return errors.New("operation returned without a name")
		}
		a.sleep(time.Second)
		if err := a.api.Do(ctx, http.MethodGet, base+current.Name, nil, &current); err != nil {
			return err
		}
	}
	return errors.New("operation timed out")
}
