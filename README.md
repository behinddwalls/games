# games

My personal games. Each one runs in the browser, and can be added to a phone's Home Screen, where
it opens full screen and works offline.

| Game | Folder |
| --- | --- |
| [Zoom Racers](https://behinddwalls.github.io/games/zoom-racers/), a 3D car racer for kids and grown-ups | [apps/zoom-racers](apps/zoom-racers) |

## Working on the games

`tool/bazel` downloads the right version of Bazel, so there is nothing else to install.

```sh
tool/bazel test //...              # run all tests
tool/bazel run //site:site.serve   # play at http://localhost:8080
```

To play on a phone that is on the same Wi-Fi, start the server with `HOST=0.0.0.0` in front of the
command, and open your computer's address on the phone. Installing for offline play needs the
published site.

Every push to `main` runs the tests and publishes the site. `tool/publish.sh` does it by hand.

## Layout

- `apps/<game>`: one folder per game, with the files it serves in `web/`
- `tool/webgame`: shared Bazel rules, offline support and the local server
- `site`: the page that lists the games, and the target that puts them all together

## Adding a game

1. Create `apps/<game>/web/` with an `index.html` that registers `./sw.js`.
2. Add a `BUILD.bazel` with a `web_game` target, like the one in `apps/zoom-racers`.
3. Add it to `site/BUILD.bazel` and `site/index.html`.
