# SubnetLab

[![CI](https://github.com/abdulrehmanh1678-hub/subnetlab/actions/workflows/ci.yml/badge.svg)](https://github.com/abdulrehmanh1678-hub/subnetlab/actions/workflows/ci.yml)
![No dependencies at runtime](https://img.shields.io/badge/runtime%20deps-0-0f766e)
![License: MIT](https://img.shields.io/badge/license-MIT-0f766e)

A networking lab that runs in your browser: an IPv4 and IPv6 subnet calculator, a VLSM planner, route summarisation, binary and hex conversion, and practice drills that show the working for every answer.

**Live demo:** https://abdulrehmanh1678-hub.github.io/subnetlab/

It is plain HTML, CSS and JavaScript modules. There is no build step, no framework and no tracking, and nothing you type leaves the page.

![IPv4 calculator showing 172.16.45.200/20 with network and host bits coloured](docs/ipv4.svg)

## What it does

| Tool | What you get |
| --- | --- |
| **IPv4 calculator** | Network, broadcast, first and last host, mask, wildcard, host count, class, address type (private, CGNAT, loopback, documentation and more, with the RFC), hex, reverse DNS, and every address in binary with network and host bits coloured. Split any block into equal subnets. Accepts `10.0.0.1/8`, `10.0.0.1/255.0.0.0`, `10.0.0.1 255.0.0.0` or a bare address (classful default). |
| **VLSM planner** | Type subnets as "name hosts", one per line. It sorts them, picks the smallest block for each, places them on correct boundaries, shows utilisation and the free blocks left over, and exports the plan as CSV. |
| **IPv6 calculator** | Short (RFC 5952) and full forms, network and last address, address count, how many /64s fit, type and multicast scope, embedded IPv4, ip6.arpa name, subnetting into /48, /56, /64 and more, plus SLAAC modified EUI-64 from a MAC address. |
| **Supernetting** | The smallest summary route for a list of networks, with how many extra addresses it covers, and the exact aggregate. Also turns any address range into the fewest CIDR blocks, and checks whether an address is inside a network. |
| **Binary and hex** | Converts between decimal, binary and hex, breaks an address into place values (128 64 32 ... 1) octet by octet, and has a /8 to /32 mask cheat sheet. |
| **Practice drills** | Three levels, 13 question types (network, broadcast, first/last host, host counts, masks, prefixes, right-sizing a subnet, same subnet or not, counting subnets, binary, IPv6 shortening). Every answer comes with a worked explanation using the block-size method. Scoring with streak bonuses, best score per level, and a list of the question types to practise next. |

Every tool keeps its input in the URL, so a link like `#ipv4?q=10.20.30.40/21` opens straight to that result.

<p>
  <img src="docs/vlsm.svg" alt="VLSM plan for 192.168.0.0/23 with six subnets" width="49%" />
  <img src="docs/drills.svg" alt="A drill question about a broadcast address with worked steps" width="49%" />
</p>

## Run it locally

```bash
git clone https://github.com/abdulrehmanh1678-hub/subnetlab.git
cd subnetlab
npm install        # dev tools only: tests, lint, jsdom
npm run serve      # http://localhost:8080
```

Opening `index.html` straight from disk will not work, because browsers block ES modules on `file://`. Any static server is fine (`python3 -m http.server` works too).

| Command | Does |
| --- | --- |
| `npm test` | Runs every test with `node:test` |
| `npm run coverage` | Tests with a coverage report |
| `npm run lint` | ESLint |
| `npm run build` | Copies the site into `_site/` for GitHub Pages |
| `npm run screenshots` | Re-draws the README pictures from the real app (see below) |

Node 22.22 or newer is needed for the dev tools. The app itself needs nothing but a modern browser.

## How it is built

```
src/
  lib/            pure logic, no DOM
    ipv4.js       parsing, masks, subnet info, splitting, ranges, aggregation, summarisation
    ipv6.js       BigInt address math, RFC 5952 compression, types, EUI-64
    vlsm.js       the VLSM allocator
    convert.js    number bases and octet breakdowns
    drills.js     question generators, answer checking, explanations, scoring
    random.js     seeded RNG so drills are reproducible in tests
  ui/             one module per tool, built with a tiny DOM helper
  main.js         tabs, hash routing, theme
tests/            unit tests, plus a jsdom test that drives the real UI
```

A few details worth knowing:

- **IPv4 math uses unsigned 32-bit numbers.** JavaScript bitwise operators are signed, so every result is normalised with `>>> 0`. Range and block maths that can reach 2^32 use plain arithmetic instead.
- **Two host-count rules.** The calculator follows RFC 3021, so a /31 has 2 usable addresses on a point-to-point link and a /32 is a host route. The VLSM planner and the drills use the 2^h - 2 rule that most courses (CCNA included) teach.
- **Leading zeros are refused.** Some tools read `010` as octal 8 and others as decimal 10, so SubnetLab asks you to fix it instead of guessing.
- **User input never becomes HTML.** All text goes in through `textContent`, and a Content Security Policy blocks inline scripts.

## Tests

The IP maths is checked against independent oracles, not just hand-picked cases:

- network and broadcast addresses against a string-based binary implementation on thousands of random inputs
- subnet membership against Node's own `net.BlockList`
- IPv6 text against Node's `net.isIPv6`, with random round trips through the short and full forms
- range-to-CIDR output for exact coverage and alignment, and VLSM plans for overlaps, alignment and size, on random input

`tests/ui.test.js` mounts the real `index.html` in jsdom and uses the app the way a person would: typing, switching tabs, splitting subnets, running a full drill. Coverage is about 98% of lines.

## Screenshots

The pictures in `docs/` are drawn by `scripts/render-screenshots.mjs`. It runs the actual app in jsdom and reads every value from the page, so the screenshots cannot drift from what the app shows.

## Deploying

`.github/workflows/ci.yml` lints and tests on Node 22 and 24 for every push and pull request. On `main`, once the repository is public, it also deploys to GitHub Pages. To use it on a fork, set **Settings > Pages > Source** to **GitHub Actions**.

## Ideas for later

- IPv6 practice questions beyond shortening (prefix math, EUI-64)
- A printable worksheet mode for drills
- Saving VLSM plans

## License

[MIT](LICENSE)
