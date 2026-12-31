# Boeing 777-300ER explorer

An interactive 3D Boeing 777-300ER you can pull apart, click through and learn from: 127 explained parts, a working GE90 engine, aircraft systems, a flight deck, a 20-stop tour, and a switch between an airport and flight.

## Run it

It is a static site with no build step. Serve the folder and open the address it prints:

```bash
python3 -m http.server
```

Opening `index.html` directly from disk does not work, because browsers block JavaScript modules there.

## Credits

- The nose and tail shape and the landing gear are adapted from "[Boeing 777-300ER Model](https://sketchfab.com/3d-models/boeing-777-300er-model-322e7961d2024bba834887878d2d49a2)" by [hakai315](https://sketchfab.com/hakai315), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). The gear was rescaled, split into parts and recoloured.
- [three.js](https://threejs.org), MIT licence (`js/vendor/three-LICENSE.txt`).

For learning only, not for flying or maintenance. Not affiliated with Boeing or GE.
