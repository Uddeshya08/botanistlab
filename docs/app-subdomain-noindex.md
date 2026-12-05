# Prevent indexing of app.jardinbotanica.com

The `app.` host still serves the live Medusa API and admin. Keep its routing and authentication unchanged.

- `docker-stack.yml` adds the `X-Robots-Tag: noindex` HTTP response header through Traefik.
- The header middleware is first in the existing router chain so it also covers the `/` to `/app` redirect, static admin files, API responses and errors.
- No storefront routes on `www.jardinbotanica.com` are affected.
- No application rebuild, database migration or new environment variable is needed for this header-only infrastructure change.
- Redeploy the stack normally to persist the labels. Alternatively, apply the same service labels on the server:

```sh
docker service update \
  --label-add 'traefik.http.middlewares.jd-backend-noindex.headers.customresponseheaders.X-Robots-Tag=noindex' \
  --label-add 'traefik.http.routers.jd-backend.middlewares=jd-backend-noindex,redirect-to-app' \
  jd-backend_api
```

This updates service labels read by Traefik; it does not change the image, secrets or task/container labels. If the deployed router has additional middlewares, retain those names in the chain too.

Verify the header on the public HTTPS host after deployment:

```sh
curl -sS -D - -o /dev/null https://app.jardinbotanica.com/
curl -sS -D - -o /dev/null https://app.jardinbotanica.com/app
curl -sS -D - -o /dev/null https://app.jardinbotanica.com/health
curl -sS -D - -o /dev/null https://app.jardinbotanica.com/store/regions
```

Each response should include `X-Robots-Tag: noindex`, even if an API route returns an authentication error. Requests directly to port 9000 bypass Traefik; this change is scoped to the public host/router.

Allow crawlers to read these responses. A blanket robots.txt disallow can prevent Google from seeing the noindex header. Existing indexed URLs leave search after recrawling; Search Console temporary removal can accelerate hiding them if needed.

References: [Google noindex guidance](https://developers.google.com/search/docs/crawling-indexing/block-indexing), [Traefik response headers](https://doc.traefik.io/traefik/middlewares/http/headers/).
