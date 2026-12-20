# Publish Element Nuwa yourself

Run this from Terminal:

```sh
cd /Users/wange/Coding/html/elementary_table
python3 publish_git.py
```

This runs the publisher checks, application tests and production build, then performs the copying, Git commit and Git push. GitHub Pages automatically deploys `main:/docs` afterwards. The script prints the uploaded commit and links to the website and deployment progress; an upload succeeding is not a claim that GitHub has finished deploying.

Preview the files that would be uploaded, without committing or pushing:

```sh
python3 publish_git.py --dry-run
```

If steps 1–3 were already completed and the current `dist/` was tested, run only steps 4–5:

```sh
python3 publish_git.py --skip-build
```

`--skip-build` refuses a missing build, newer application sources, changed public data, missing Google verification, broken entry-point assets and mismatched scientific snapshot checksums. It cannot prove that you ran tests, so the normal command is recommended.

You can provide a commit message:

```sh
python3 publish_git.py -m "Improve the electron diagram"
```

## What the script copies

- `dist/` contents directly into the publishing checkout's `docs/`, including `index.html`, `assets/`, `data/`, the analytics configuration and Google verification HTML.
- Application source from `src/` and `public/`, package/build configuration, tests, dataset manifests and the publishing script/instructions.
- Your existing public README is retained; a link to these instructions is added once.

Your working project's `docs/` is not the upload destination and is never copied wholesale. Raw downloads, staging folders and original source archives remain local. A fresh temporary Git checkout is created for each run and removed afterwards, so no manually maintained publishing folder is required. Previously published hashed assets remain available for cached pages. The script does not force-push or overwrite unrelated remote files. If another push races yours, Git rejects the upload; rerun after reviewing that remote change.

No version number is changed automatically. If you want a new numbered release, update `package.json`, `package-lock.json` and `public/release.json` consistently before running the command. Every uploaded change has its own Git commit regardless of the app version.

## One-time requirements

- Python 3.9+ and Git.
- Node.js 22.16+ and installed project dependencies (`npm ci`). The script invokes the installed TypeScript/Vite tools through Node, so it does not depend on a temporary npm CLI remaining intact.
- Permission to push to `https://github.com/rfeynman/element-nuwa.git`. The script uses your existing GitHub CLI login when available, otherwise your configured Git credentials. If needed, sign in once with `gh auth login`.

Both publishers can use the Node runtime provided by Codex when it is available and Node is missing from your terminal. For a standalone Node installation outside the usual locations, pass `--node /path/to/node` or set `ELEMENT_NUWA_NODE`. Cloudflare publishing still needs Node to run Wrangler with `--skip-build`.

The script never stores passwords or API tokens. It is not a sign-up, pricing or hosting change. The destination remains:

- Website: https://rfeynman.github.io/element-nuwa/
- Repository: https://github.com/rfeynman/element-nuwa
- Branch/folder: `main:/docs`

Check the repository's Actions page after uploading, then open the public website. A hard refresh may be needed to clear an older cached page.

## Publish to Cloudflare Pages

The GitHub script is now named `publish_git.py`. To update **https://element-nuwa.pages.dev/** instead, use:

```sh
python3 publish_flare.py
```

It runs the publisher checks, application tests and build, validates the output, checks that the authorized account owns the existing project, and uploads a clean copy of the checked files with Wrangler. It then compares all live files with the uploaded build, allowing time for deployment and Cloudflare's canonical HTML redirects. A verification failure after a successful upload is reported as pending, not as an unchanged website. It does not commit, push or update GitHub.

Preview without uploading or contacting the Cloudflare account:

```sh
python3 publish_flare.py --dry-run
```

Upload an already tested, current build without rebuilding:

```sh
python3 publish_flare.py --skip-build
```

The script reuses the project-local Wrangler 4.168.0 tools and encrypted login under ignored `.cloudflare/`. It does not copy those tools or credentials into the upload, create projects, change hosting providers, or use a force flag. If tools need reinstalling, use `npm install --prefix .cloudflare/tools wrangler@4.168.0`. If sign-in expires, authorize Wrangler again using the same project-local configuration. Python 3.9+ and Node.js 22.16+ are required. `--node /path/to/node` works with either publisher.
