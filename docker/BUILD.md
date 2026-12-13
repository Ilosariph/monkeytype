## Build locally

From root directoy:

```
  docker buildx build --progress=plain --no-cache -t monkeytype/monkeytype-backend:latest . -f  ./docker/backend/Dockerfile
  docker buildx build --progress=plain --no-cache -t  monkeytype/monkeytype-frontend:latest . -f  ./docker/frontend/Dockerfile
```

## Build and push to your own registry

```
  docker login registry.example.com
  ./docker/build-and-push.sh [--latest] registry.example.com [tag]
```

Pushes `registry.example.com/monkeytype-backend` and `registry.example.com/monkeytype-frontend` as `:<tag>` (defaults to the git short sha). `:latest` is only updated with `--latest`, so test builds don't reach instances that pull `:latest`. Set `PLATFORMS=linux/amd64,linux/arm64` for multi-arch builds. Redis and MongoDB use the stock Docker Hub images.
