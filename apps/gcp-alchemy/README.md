Experimental approach with Alchemy as a deployment orchestrator instead of
Pulumi, trying to see how far I can get with this setup.

Two things to keep in mind the whole way:

1. **Effect** — Alchemy resources are Effects. `yield*` means "create or look
   up this thing, then give me its outputs." The generator is just a list of
   those, in order.
2. **GCP** — the same names as the console (`gcloud run`, Artifact Registry,
   IAM, API Gateway). Alchemy is declaring those resources, not inventing a
   new cloud.

This package is a learning stack. Product Nest still lives in `apps/nest` +
`apps/gcp` (Pulumi). Don't point this at production unless that is actually
what you mean.

## 1. Login to Alchemy with gcloud

```sh
# in apps/gcp-alchemy
pnpm exec alchemy profile edit --add GCP
✓ GCP authentication method · gcloud login
✓ gcloud credentials · default
✓ Default GCP region · europe-west3
```

Imperative way (named gcloud configuration):

```sh
gcloud config configurations create work --no-activate
gcloud auth login --configuration=work
gcloud config set project my-project --configuration=work
alchemy profile edit --add GCP --method gcloud --set configuration=work
```

## 2. First resource: a Storage bucket

`Alchemy.Stack` takes three arguments:

1. **Name** of the stack (`"Alchemy experiment"`).
2. **Options** — `providers` (which clouds this stack may talk to) and
   `state` (where Alchemy remembers what it already created). `GCP.state()`
   is itself a bucket. That is why the first deploy also created
   `gs://alchemy-state-cravfted/`. Next time you run this on another
   machine, it reads the same state instead of inventing a second copy of
   every resource.
3. **An `Effect.gen`.** Each `yield*` is one resource. What you `return` is
   printed after a successful deploy. That is just a convenience so you can
   see names and URLs without opening the console.

`yield* GCP.Storage.Bucket("Bucket", {})` is Effect's way of saying "I
depend on this bucket existing." The string `"Bucket"` is the _logical_ id
inside the stack (stable across deploys). GCP still generates a physical
bucket name.

```ts
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "Alchemy experiment",
  {
    providers: GCP.providers(),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    const bucket = yield* GCP.Storage.Bucket("Bucket", {});
    return {
      bucketName: bucket.bucketName,
    };
  }),
);
```

Deploy:

```sh
pnpm alchemy deploy
```

```
• Cloud Storage state bucket 'alchemy-state-cravfted' not found; deploying it.
[11:48:09.767] INFO: Cloud Storage state store: creating bucket alchemy-state-cravfted in europe-west3
✓ Plan ready (12.0s)

✓ Deploy
────────────────────────────────────────────
Plan · 1 created

✓ Bucket (GCP.Storage.Bucket) created (2.3s)

────────────────────────────────────────────
Stack deployed (1/1) (5.1s)

{
  bucketName: 'alchemy-experiment-bucket-live-dennis-6hdkf6plotsf6clf'
}
```

Confirm in GCP, not only in Alchemy's printout:

```sh
gcloud storage ls
```

```
gs://alchemy-experiment-bucket-live-dennis-6hdkf6plotsf6clf/
gs://alchemy-state-cravfted/
```

Tear it down (this stack's resources, plus anything else it owns):

```sh
pnpm alchemy destroy
```

## 2b. `Effect.gen` vs `Effect.succeed` (you will hit this)

Alchemy wants an **Effect** everywhere: the stack body, a Function's
construction argument, and `fetch` / `run`. There are two common ways to
make one. Mixing them up is how you get the "this generator doesn't yield
anything" / "yield of non-Effect" errors.

### `Effect.succeed(value)` — already have the result

Use this when there is **nothing to wait on**. No `yield*`, no resource,
no `HttpServerRequest`. You wrap a plain value so the type is still
`Effect`.

```ts
Effect.succeed({
  fetch: Effect.succeed(HttpServerResponse.text("Hello from Cloud Run!")),
});
```

That is the whole hello-world Function: construction does not bind a
bucket or a database, and `fetch` does not read the request. Two
`succeed`s, nested, is correct. The outer one is "here is the handler
map." The inner one is "here is the HTTP response."

### `Effect.gen(function* () { … })` — you need `yield*`

Use this when the next line **depends on an Effect's success**.
`yield*` unwraps that Effect. The thing on the right **must be an
Effect** (a resource, `HttpServerRequest`, `request.json`, a binding
client, …).

```ts
Effect.gen(function* () {
  const bucket = yield* GCP.Storage.Bucket("Bucket", {});
  const files = yield* GCP.Storage.ReadWriteBucket(bucket);
  return {
    fetch: Effect.gen(function* () {
      const request = yield* HttpServerRequest;
      const body = yield* request.json;
      yield* files.put("last.json", JSON.stringify(body));
      return yield* HttpServerResponse.json(body);
    }).pipe(Effect.orDie),
  };
});
```

Construction `gen` = deploy/start time (`yield*` resources). Inner
`fetch` `gen` = per request (`yield*` the request, then IO). Those are
two different times. A resource `yield*` does not belong inside `fetch`.

### The "not yielding anything" error

```ts
// lint / Effect language service: generator never yields
Effect.gen(function* () {
  return {
    fetch: Effect.succeed(HttpServerResponse.text("hello")),
  };
});
```

You opened a generator and never `yield*`. That is just an expensive
`Effect.succeed`. Rewrite it as `Effect.succeed({ fetch: … })`.

Same smell in the stack file:

```ts
// works, but the gen is pointless — only one yield, and it is the whole body
Effect.gen(function* () {
  return yield* bareApi;
});

// same thing
bareApi;
```

`alchemy.run.ts` can take `bareApi` as the third argument directly once
you notice that.

The opposite error is `yield*` of a non-Effect:

```ts
yield * HttpServerResponse.text("hello"); // not an Effect — it is a response
return HttpServerResponse.text("hello"); // ok inside gen
return yield * HttpServerResponse.json(body); // json() returns Effect — yield*
```

Rule of thumb: **if you `yield*` it, it has to be an Effect. If you
never `yield*`, don't use `gen`.** `succeed` for constants, `gen` for
sequences.

`Effect.orDie` on `fetch` means "turn Effect failures into a crash for
this request" so they become 500s instead of an unhandled defect you
forgot to map. Construction usually should _not_ `orDie` a missing
resource — you want the deploy to fail in the plan.

## 3. Cloud Run, before we touch Nest

This is the part I actually want to learn. Cloud Run is "put a container
on a URL, scale to zero." Alchemy has several _shapes_ of that same
product. They all end as Cloud Run. The difference is who builds the
image, and what the process is supposed to do.

### 3a. `GCP.Function` — Effect `fetch` (the tutorial default)

`GCP.Function` **is** `GCP.Run.Service`. `main: import.meta.url` means:
bundle _this file_, build a Node container locally (Docker must be
running), push it to Artifact Registry, deploy a revision. Cloud Run then
calls your `fetch` Effect on every HTTP request.

```ts
import * as GCP from "@alchemy.run/gcp";
import * as Effect from "effect/Effect";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

export default class Api extends GCP.Function<Api>()(
  "Api",
  { main: import.meta.url, invokerIamDisabled: true },
  Effect.succeed({
    fetch: Effect.succeed(HttpServerResponse.text("Hello from Cloud Run!")),
  }),
) {}
```

Construction and `fetch` both have nothing to `yield*`, so both are
`succeed` (see [2b](#2b-effectgen-vs-effectsucceed-you-will-hit-this)).
If you later `yield*` a Firestore binding in construction, that outer
`succeed` becomes a `gen`. If `fetch` later reads `HttpServerRequest`,
that inner `succeed` becomes a `gen`.

`invokerIamDisabled: true` turns off the IAM check on `run.routes.invoke`.
Anyone who can reach the URL can call it. Fine for a hello world. Wrong
for an API that should only be hit through a gateway.

Yield it from the stack and print `api.uri`.

### 3b. Same program, Google builds it: `GCP.CloudFunctions.Function`

Same `fetch` Effect. No Docker on your laptop. Alchemy uploads a bundle;
Google builds the image. Slower deploys. Still Cloud Run underneath. You
open it with `roles/run.invoker` on `allUsers` (or you leave it private).

Use this when the machine running `alchemy deploy` has no Docker. Prefer
`GCP.Run.Service` / `GCP.Function` when it does.

### 3c. Other ways a Cloud Run _service_ gets called

These are all still HTTP to a service. Only the _caller_ changes.

**1. Browser / `curl` to `https://….run.app`**

What we do in the learning Nest deploy. Needs either
`invokerIamDisabled: true` or `roles/run.invoker` for the caller.

**2. Another Cloud Run service (`GCP.Run.InvokeService`)**

Service A is private. Service B gets a binding that mints an identity
token and calls A's URL. A's IAM must grant B's service account
`roles/run.invoker`. This is "microservice to microservice" without a
public URL.

**3. Pub/Sub push, Cloud Scheduler, Eventarc**

Google's service holds a service account. That account gets
`roles/run.invoker`. The event is just an HTTP POST to your service.
Alchemy's event sources set that grant up when you `yield*` them.

**4. API Gateway in front (the product shape — next step, not this deploy)**

The browser never sees `*.run.app`. Gateway checks Firebase JWTs, then
calls Cloud Run with _Gateway's_ service account. Cloud Run stays IAM
private. See [Next: private Run + Gateway](#6-next-private-cloud-run--api-gateway).

### 3d. Cloud Run _jobs_ (not a URL) and tasks

A **service** answers HTTP and stays around for more requests. A **job**
starts, does work, exits. Nothing is billed between runs.

Alchemy: `GCP.Run.Job`. You return `run` instead of `fetch`.

```ts
export default class Summarize extends GCP.Run.Job<Summarize>()(
  "Summarize",
  { main: import.meta.url, taskCount: 4, parallelism: 2, timeout: "300s" },
  Effect.gen(function* () {
    return {
      run: Effect.gen(function* () {
        const index = process.env.CLOUD_RUN_TASK_INDEX;
        yield* Effect.log(`task ${index}`);
      }).pipe(Effect.orDie),
    };
  }),
) {}
```

Vocabulary GCP uses (this confused me):

- **Job** — the definition (image, timeout, how many copies).
- **Execution** — one start of that job (manual, Scheduler, or another
  service via `GCP.Run.RunJob`).
- **Task** — one copy of the container inside an execution.
  `taskCount: 4` and `parallelism: 2` means four tasks, two at a time.
  Each task reads `CLOUD_RUN_TASK_INDEX` (0..3) so it can take a slice of
  the work. Product Nest uses this for the event-log **compactor** (one
  task, a Cloud Run Job, Scheduler to start it).

Ways to start a job:

- `gcloud run jobs execute …`
- another service: `yield* GCP.Run.RunJob(Summarize)` then call it
- Cloud Scheduler HTTP POST to `https://run.googleapis.com/v2/${job.name}:run`
  with the job's own SA granted `roles/run.invoker` on the job

Jobs have no `*.run.app` URL. If you need HTTP, that is a service.

## 4. This experiment: a Nest (Express) API on Cloud Run

The common GCP thing people want: "I already have an Express/Nest app.
Put it on Cloud Run."

`apps/bare-api` is that app. Nest on Express, in-memory books, Dockerfile
that runs `nest build` then `node dist/main.js`. It listens on `0.0.0.0`
and `PORT` (Cloud Run injects `8080`).

We **cannot** put that into `GCP.Function`'s `fetch`. That slot is Effect
HTTP. Nest already has a server. If we filled in `fetch`, we would be
rewriting books in Effect, not deploying Nest.

So we skip `main` / `fetch` and do the three-resource version:

1. Artifact Registry repo (Docker format) — a place in GCP for images.
2. `Docker.Image` — build `apps/bare-api/Dockerfile` on your machine, push
   into that repo.
3. `GCP.Run.Service` — Cloud Run _pulls_ that image and runs it.

Docker must be running. `gcloud` must be logged in. Artifact Registry's
docker password is `gcloud auth print-access-token` (username
`oauth2accesstoken`). Same login as the Alchemy GCP profile.

### Stack file stays small

`alchemy.run.ts` is still name + providers + state + `Effect.gen`. We
`Layer.mergeAll` Docker next to GCP because now we build images. The Nest
resources are imported and `yield*`'d, same idiom as the bucket.

```ts
import * as Docker from "@alchemy.run/docker";
import * as GCP from "@alchemy.run/gcp";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { bareApi } from "./src/services/bare-api.ts";

export default Alchemy.Stack(
  "Alchemy experiment",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    return yield* bareApi;
  }),
);
```

Whatever `bareApi` returns is still the console output.

### `src/services/bare-api.ts` — three `yield*`s

Order matters. Each resource needs the previous one's outputs.
`Output.interpolate` is Alchemy's typed string concat for those outputs
(they are not plain strings until deploy).

**1. `GCP.ArtifactRegistry.Repository`** — `format: "DOCKER"`. Physical
name looks like `europe-west3-docker.pkg.dev/<project>/bare-api`. That is
not the running API. It is only the shelf the image sits on.

**2. `Docker.Image`** — `context` is the Nest folder. `name` is
`${registryUri}/books` so the image is _inside_ that repo.
`platform: "linux/amd64"` because Cloud Run is amd64; a Mac would otherwise
push arm64 and the revision would fail to start. `registry` is the login
for the push.

**3. `GCP.Run.Service`** — no `main`. `template.containers[0].image` is
the digest from step 2 (`repoDigest` if we have it, else the tag). Cloud
Run's control plane pulls from Artifact Registry when it starts a
revision. Your laptop is out of the picture after the push.

`invokerIamDisabled: true` on this learning service so `curl` works
without an identity token. Product Nest does **not** do this.

```ts
return {
  registry: images.registryUri,
  image: image.imageRef,
  url: nest.uri,
};
```

### Deploy

```sh
# in apps/gcp-alchemy
# Docker running, gcloud logged in
pnpm alchemy:deploy
```

First time: create repo → build Nest image → push → Cloud Run service
account → revision. Later deploys reuse Docker layers if Nest did not
change.

## 5. Did it actually land in GCP?

Alchemy's printout is not the source of truth. Use the same `gcloud`
commands you would after a console click-ops. Set the project/region to
match the Alchemy profile (`europe-west3` here).

```sh
PROJECT=$(gcloud config get-value project)
REGION=europe-west3

# The shelf: Docker repo + the books image we pushed
gcloud artifacts repositories list --location="$REGION"
gcloud artifacts docker images list "$REGION-docker.pkg.dev/$PROJECT/bare-api"

# The running service (look at URL, image digest, IAM disabled?)
gcloud run services list --region="$REGION"
gcloud run services describe BareApi --region="$REGION" \
  --format='yaml(status.url, spec.template.spec.containers[0].image)'

# Who can invoke? Learning deploy: invoker IAM disabled, so this may be empty.
# After we go private, you want *only* the Gateway SA here, never allUsers.
gcloud run services get-iam-policy BareApi --region="$REGION"

# Logs from the Nest process (the "Listening on …" line from main.ts)
gcloud run services logs read BareApi --region="$REGION" --limit=20
```

Hit the books API (learning: public URL):

```sh
curl "$(gcloud run services describe BareApi --region="$REGION" --format='value(status.url)')/books"
```

If Cloud Run is up but `/books` 404s, the image is running a different
process than you think — check the image digest against
`gcloud artifacts docker images list`. If the service is 403, IAM is on
and your curl has no identity token (that is the _correct_ failure once
we go private).

Tear down:

```sh
pnpm alchemy:destroy
```

Then confirm the service and repo are gone:

```sh
gcloud run services list --region="$REGION"
gcloud artifacts repositories list --location="$REGION"
```

## 6. Next: private Cloud Run + API Gateway

Once this Nest URL works, the next learning step is the topology product
already uses in Pulumi (`apps/gcp`):

```
browser  --Firebase JWT-->  API Gateway  --Google identity-->  Cloud Run (Nest)
```

Cloud Run becomes **IAM private**. The browser must not call `*.run.app`.

### What "private" means here (easy to get wrong)

- **Not** `ingress: internal only`. API Gateway cannot reach
  internal-only Cloud Run. Ingress stays `INGRESS_TRAFFIC_ALL`.
- **Privacy is IAM.** Only identities with `roles/run.invoker` on that
  service can get a 200. Everyone else gets 403, URL or not.
- **Never** `allUsers` on Nest. **Never** `invokerIamDisabled: true` once
  Gateway exists.

Alchemy sketch (not implemented in this stack yet):

```ts
// Drop invokerIamDisabled. Default = IAM required.
const nest =
  yield *
  GCP.Run.Service("BareApi", {
    template: {
      containers: [{ image: image.repoDigest ?? image.imageRef, ports: [{ containerPort: 8080 }] }],
    },
  });

const gatewaySa =
  yield *
  GCP.IAM.ServiceAccount("Gateway", {
    displayName: "API Gateway caller",
  });

// This is the important binding: Gateway may invoke Run. Nothing else.
yield *
  GCP.IAM.Member("GatewayInvokesNest", {
    kind: "run.service",
    name: nest.name,
    role: "roles/run.invoker",
    member: Output.interpolate`serviceAccount:${gatewaySa.email}`,
  });
```

Roles worth knowing (the "who is allowed to do what" battle):

| Role                           | On what               | Who                        | Why                                                    |
| ------------------------------ | --------------------- | -------------------------- | ------------------------------------------------------ |
| `roles/run.invoker`            | Cloud Run **service** | Gateway SA only            | May HTTP-call Nest                                     |
| `roles/iam.serviceAccountUser` | Gateway SA            | whoever deploys Gateway    | Gateway runtime may _be_ that SA                       |
| Artifact Registry reader       | the Docker repo       | Cloud Run's own runtime SA | Pull the image (Alchemy usually wires this)            |
| `roles/apigateway.admin` etc.  | project               | you / CI                   | Creating the Gateway config (deploy time, not runtime) |

Product Pulumi also gives Nest a **custom audience** that matches the
Gateway backend JWT audience, and Nest checks
`GATEWAY_SERVICE_ACCOUNT_EMAIL` so a random SA with `run.invoker` is not
enough. Alchemy Gateway (`GCP.ApiGateway`) is the next resource to try
after this public Nest deploy works.

Verify privacy _before_ celebrating Gateway:

```sh
# Must 403 without a token, once invoker IAM is on
curl -i "$NEST_URL/books"

# Must 200 with a token minted as the Gateway SA (not your user, unless you
# also granted yourself invoker — don't, if you are testing the real path)
gcloud auth print-identity-token --audiences="$NEST_URL"
```

Gateway's public URL is what the web app would get as `VITE_NEST_API_URL`.
Direct `run.app` stays a 403.

## 7. Two battles at once

If something fails, decide which layer first:

- **Effect / Alchemy** — "did `yield*` run? is the logical id stable? did
  we `Layer.mergeAll` Docker? is `Output.interpolate` missing?" Plan
  output and Alchemy state.
- **GCP** — "did the image exist in Artifact Registry? did Cloud Run pull
  that digest? does IAM allow this caller?" The `gcloud` commands in
  section 5.

The first bucket was only battle one (a resource + state). Nest on Cloud
Run is both: Effect resources that create GCP objects that have to play
nice (registry push, Run pull, later Gateway invoker).
