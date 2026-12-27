# Zoom Racers

Three laps against five rivals, on three tracks.

- **Kids:** the car drives itself and can't leave the road. Touch the left or right side to steer.
- **Normal and Pro:** gas, brake and boost. Brake while turning to drift, which fills the boost meter.
- Stars fill the boost meter too, and blue arrows on the road give a free boost.
- The first race in each kind of driving starts with a short tour. The ? button shows it again.
- On a computer: arrow keys or WASD, space to boost, P to pause.

## Code

- `web/js/track.js`: the circuits. Each is a list of points that the road runs through.
- `web/js/sim.js`: all the rules, with no graphics, so `sim_test` can run whole races.
- `web/js/scene.js`: everything that is drawn, made in code with three.js.
- `web/js/cars.js`: the vehicles, each built from a few measurements. The brands are made up.
- `web/js/audio.js`: sounds, also made in code.
- `web/js/main.js`: menus, controls and the main loop.

Add `?debug` to the address to get `zoom` in the console, and to turn off offline storage while
you make changes.
