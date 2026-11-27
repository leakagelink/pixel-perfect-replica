# Pixel-Perfect Replica

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b8270ea4-ad5a-4c8b-9cfd-acfd0a5e20de).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

```sh
npm i
npm run dev
```

The catalogue, accounts, watchlist, playback rights, and studio workspace are stored in `data/kathayan.db`. The first launch creates a founder account and writes the password to `data/local-access.txt`. That file is not committed.

Sign in at `/login`, then open `/admin` for the editorial desk. Premium films stay locked until a plan is granted there. Google Play, DRM, and push keys are read from environment variables and are not stored in source. See `.env.example`.
