Experimental approach with alchemy as a deployment orchestrator instead of Pomi, trying to see how far I can get with this setup.

commands ran 

1 . Login to alchey with gcloud
```sh
// in apps/gcp-alchemy
pnpm exec alchemy profile edit --add GCP
✓ GCP authentication method · gcloud login
✓ gcloud credentials · default
✓ Default GCP region · europe-west3
```

 impreative way

 ```sh
gcloud config configurations create work --no-activate
gcloud auth login --configuration=work
gcloud config set project my-project --configuration=work
alchemy profile edit --add GCP --method gcloud --set configuration=work
 ```


To create a simple bucket, our first thing that we're going to attempt to create is that can, we just do this. We just add it there. It's an effect program. So it's going to have some effect syntax, but it's all quite forable. So in effect of gen, the second place where the second argument. The first argument is the name of your project. The second argument, the name of your stock. The second argument is like the options. your provider, that's GP, the state, GCP dot state in this state thing, it's going to save it it's going to create a bucket for us. And in that bucket, it's going to save all of our remote thing so that next time it gets run. Maybe it's run on another machine or run on C, it's going to use the exact same state that we've already created. And then third parameter is the effect of Gen, which is. I think an effect way of passing in composable options. And there we can see that we have all you have to do is yield. and all the this is more of effect effect idioms, but you know, there it's a way of passing like chain options and you yield something. And then the other thing yielding can also react to it or take it in as a parameter. In this case, we just. Yielding GCP dot storage bucket. and then give it our name. In this case, we just called it bucket. but it also gets like like a bucket name automatically. So there, the thing that we return is what will be printed out in the console once their command has run successfully, which is kind of nice too because now bucket name we can see that bucket name that this was successfully created. So this is actually cool.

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
    // resources go here next
    const bucket = yield* GCP.Storage.Bucket("Bucket", {});
    // outputs to be printed on console
    return {
      bucketName: bucket.bucketName,
    };
  }),
);
```
And to deploy it we run

```sh
pnpm alchemy deploy


// outputs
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

and to confirmthat it worked

```sh
gcloud storage ls

// outputs
gs://alchemy-experiment-bucket-live-dennis-6hdkf6plotsf6clf/
gs://alchemy-state-cravfted/
```

And to eventually destro it

```sh
pnpm alchemy destroy
```

