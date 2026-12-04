# Baby steps (landing)

This is the **finished learning diary**: bucket → Nest on Cloud Run → Function
front door → IAM, secrets, `gcloud` ENOENT, prefixes, JSON `Content-Type`.
Do not use it as the production deploy guide.

Current package docs (product deploy log): [README.md](./README.md).

---

Experimental approach with Alchemy as a deployment orchestrator instead of
Pulumi, trying to see how far I can get with this setup.

Two things to keep in mind the whole way:

1. **Effect** — Alchemy resources are Effects. `yield*` means "create or look
   up this thing, then give me its outputs." The generator is just a list of
   those, in order.
2. **GCP** — the same names as the console (`gcloud run`, Artifact Registry,
   IAM, API Gateway). Alchemy is declaring those resources, not inventing a
   new cloud.

This file is a **learning diary**, not the production deploy guide. Product
Nest still lives in `apps/nest`. Production GCP is this package (`infra/gcp`,
Alchemy). Pulumi is the experiment at `infra/experimental-gcp-pulumi`. Don't
deploy unless that is actually what you mean.

## 1. Login to Alchemy with gcloud

```sh
# in infra/gcp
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
import { nestImage } from "./src/services/bare-api-image.ts";
import BareApi from "./src/services/bare-api.ts";
import Gateway from "./src/services/gateway.ts";

export default Alchemy.Stack(
  "Alchemy experiment",
  {
    providers: Layer.mergeAll(GCP.providers(), Docker.providers()),
    state: GCP.state(),
  },
  Effect.gen(function* () {
    yield* nestImage;
    const api = yield* BareApi;
    const gateway = yield* Gateway;
    return {
      nestUrl: api.uri,
      gatewayUrl: gateway.uri,
      nestServiceId: api.serviceId,
    };
  }),
);
```

`nestImage` is Docker + `gcloud` (laptop only). `BareApi` is the Nest Cloud
Run **class**. `Gateway` is a `GCP.Function` in front. Curl **gatewayUrl**,
not nestUrl.

### `src/services/bare-api.ts` — image service, no `gcloud`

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

**3. `GCP.Run.Service` class `BareApi`** — no `main`. Image is
`${registryUri}/books:latest` after the stack push. Cloud Run pulls from
Artifact Registry. **No `invokerIamDisabled`.** Curl nestUrl → 403. The
gateway SA is the only invoker (`InvokeService`).

`gcloud` / `Docker.Image` live in `bare-api-image.ts`, imported **only**
from `alchemy.run.ts`. Putting them on the `BareApi` class made Gateway
crash (see [6](#6-function-as-front-door-what-we-stumbled-on)).

### Deploy

```sh
# in infra/gcp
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

# Running services. Nest id is `bare-api`. Gateway is a generated name.
gcloud run services list --region="$REGION"
gcloud run services describe bare-api --region="$REGION" \
  --format='yaml(status.url, spec.template.spec.containers[0].image)'

# Who can invoke Nest? Only the Gateway runtime SA (`roles/run.invoker`).
# Not allUsers. Not your user. Curl nestUrl without a token must be 403.
gcloud run services get-iam-policy bare-api --region="$REGION"

# Logs from the Nest process (the "Listening on …" line from main.ts)
gcloud run services logs read BareApi --region="$REGION" --limit=20
```

Hit books through the **gateway** (public). Prefix `/bare-api` or `/b`:

```sh
GW=$(gcloud run services list --region="$REGION" \
  --format='value(status.url)' \
  --filter='metadata.name:alchemy-experiment-gatewa')
curl "$GW/health"
curl "$GW/bare-api/books"
curl "$GW/b/"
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

## 6. Function as front door (what we stumbled on)

Alchemy does **not** yet model Google API Gateway (Api + Gateway in
`europe-west1`) the way Pulumi does. The learning stand-in is
`GCP.Function` (`src/services/gateway.ts`): public URL, IAM-private Nest,
`InvokeService` for the hop.

```
curl gatewayUrl  --(no JWT yet)-->  Gateway Function  --Google ID token-->  Nest
```

Product later:

```
browser  --Firebase JWT-->  API Gateway  --Google identity-->  Nest
```

Firebase check is **commented** in Gateway `fetch` (JSDoc `@example`). Do
not forward the Firebase token. `InvokeService` already sends the Gateway
SA's Google identity token. Nest would trust that SA, not the Firebase JWT.

### What "private" means (easy to get wrong)

- **Not** `ingress: internal only`. A gateway cannot reach internal-only
  Run. Ingress stays ALL.
- **Privacy is IAM.** `roles/run.invoker` on Nest. Curl nestUrl → 403.
- Gateway itself uses `invokerIamDisabled: true` so we can curl it.
  Nest does **not**.

`InvokeService` (the `yield*`) is the IAM grant + bound URI. `.provide(
GCP.Run.InvokeServiceHttp)` is only Effect DI (metadata tokens +
HttpClient). Mixing those up is why "is provide a dependency?" kept
coming up. Provide does **not** grant `run.invoker`.

### Deploy vs destroy

Same stack name (`"Alchemy experiment"`) + `GCP.state()` (the
`alchemy-state-cravfted` bucket) **updates** resources. Do not destroy
just to add Gateway. Destroy is a blank slate (Run, Function, registry,
secret, SAs). Resources **removed from code** still in state get deleted
on the next deploy (the first Storage bucket went that way).

### Secret Manager: container ≠ version

Alchemy created secret id `bare-api-secrets`. Cloud Run
`secretKeyRef` `latest` **requires a version**. Empty secret →

`Secret …/versions/latest was not found`

Add the dummy yourself (not in git):

```sh
printf 'postgres://dummy:dummy@localhost:5432/dummy' | \
  gcloud secrets versions add bare-api-secrets --data-file=-
```

Then GET `/bare-api/` (hello) echoes `DATABASE_URL`. Grant
`secretAccessor` on the **Nest runtime SA** (`BareApiRuntime`) _before_
the Run service exists, or the first revision cannot read the secret.

### `gcf-admin-robot` is not our SA

First Gateway create died with:

`Service account service-<PROJECT_NUMBER>@gcf-admin-robot.iam.gserviceaccount.com does not exist`

That is Google's **Cloud Functions service agent** (builds Function
source). Not `BareApiRuntime`, not the Gateway runtime SA, not super
admin. Enable the API and mint the identity:

```sh
gcloud services enable cloudfunctions.googleapis.com
gcloud beta services identity create --service=cloudfunctions.googleapis.com
```

### Construction runs twice — `gcloud` ENOENT / PORT 8080

Alchemy Part 2: Function **construction** runs at `alchemy deploy` **and
again when the container starts**. `fetch` is per request.

Cloud Run then said "failed to listen on PORT=8080". Logs were:

`spawnSync gcloud ENOENT` (`auth print-access-token`)

I imported Nest's image-build Effect into Gateway. Alchemy **classes are
Effects**. `yield* GCP.Run.InvokeService(BareApi)` **re-runs BareApi's
props** at Gateway boot. There is no `gcloud` in the Function image, so
Node exited before bind.

`Service.lookup({ serviceId: "bare-api" })` is the wrong escape: lookup
is for a service **this stack does not manage**, and it failed until
`bare-api` existed (`LookupNotFoundError`).

Fix: `bare-api-image.ts` (Docker + `gcloud`) imported **only** from the
stack. `bare-api.ts` is the class Gateway InvokeService's — Artifact
Registry, runtime SA, secret, `:latest` image. No `child_process`.

### JSON looked like text

`HttpServerResponse.text(body, { status })` with no `contentType` is
`text/plain`. Nest `/books` was JSON in the body. Copy
`response.headers["content-type"]`. Forward the request `Content-Type` on
POST too.

### Paths so Gateway and Nest do not collide

| URL                                  | Who                                                  |
| ------------------------------------ | ---------------------------------------------------- |
| `GET {gateway}/health`               | Gateway only `{ ok, service: "gateway" }`            |
| `GET {gateway}/bare-api/…` or `/b/…` | Strip prefix, hop to Nest (`/books`, `/`, `/events`) |
| `GET {gateway}/`                     | 404                                                  |
| `{nestUrl}/books`                    | 403 (IAM)                                            |

If Nest adds `/health`, that is `{gateway}/bare-api/health`.

SSE: `backend.fetch()` buffers `response.text`. Use `httpClient` +
`HttpClientResponse.stream` + `HttpServerResponse.stream`. Product API
Gateway needs `--enable-streaming` for the same reason.

IN / HOP / OUT in `gateway.ts`: browser hits Gateway, signed hop to Nest,
response back on the Gateway connection.

### SAs (who is who)

| Account                     | What                                                           |
| --------------------------- | -------------------------------------------------------------- |
| Your user / gcloud          | Deploy. Super admin on the project if you set it. Not runtime. |
| `BareApiRuntime`            | Nest process. `secretAccessor`. No `run.invoker` on itself.    |
| Gateway Function runtime SA | `run.invoker` on Nest via `InvokeService`.                     |
| `service-…@gcf-admin-robot` | Google. Builds Function images.                                |

### `react-devtools-core` UNRESOLVED_IMPORT

Alchemy bundles Gateway and walks `@alchemy.run/sigil`. Sigil optional
`import("react-devtools-core")` for local DevTools. Not installed. Deploy
still succeeds. Ignore on Cloud Run.

### Roles

| Role                                 | On what            | Who                | Why            |
| ------------------------------------ | ------------------ | ------------------ | -------------- |
| `roles/run.invoker`                  | Nest service       | Gateway runtime SA | HTTP hop       |
| `roles/secretmanager.secretAccessor` | `bare-api-secrets` | `BareApiRuntime`   | `DATABASE_URL` |
| Artifact Registry reader             | Docker repo        | Nest runtime SA    | Pull image     |
| Cloud Functions service agent        | project            | Google robot       | Build Gateway  |

### Verify after deploy

```sh
# Must 403
curl -i "$NEST_URL/books"

# Gateway
curl "$GATEWAY_URL/health"
curl "$GATEWAY_URL/bare-api/books"
```

Direct `run.app` (Nest) stays 403. `gatewayUrl` is the public URL. Google
API Gateway + Firebase JWT is still the product shape, not this Function.

## 7. Two battles at once

If something fails, decide which layer first:

- **Effect / Alchemy** — "did `yield*` run? is the logical id stable? did
  Function construction spawn `gcloud` at boot? is `InvokeService`
  pointing at a class that Docker-builds?" Plan output and Alchemy state.
- **GCP** — "does the secret have a version? does `gcf-admin-robot`
  exist? did Cloud Run listen on 8080? is nestUrl 403?" Section 5 + 6.

The first bucket was only battle one (a resource + state). Nest + Gateway
is both: Effect resources that create GCP objects that have to play nice
(registry push, Run pull, Function bundle, invoker IAM).
