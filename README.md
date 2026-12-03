# bowencui123.github.io

Personal academic website of Bowen Cui, Computer Science Ph.D. student at George Mason University.

Live site: [bowencui123.github.io](https://bowencui123.github.io)

Built on [Anleeno Academic](https://github.com/Anleeno/anleeno-academic), a React + Vite academic portfolio template.

## Editing content

All content lives in JSON files under `config/`; no React or CSS changes are needed for routine updates.

| Content | File |
| --- | --- |
| Site title, description, footer name | `config/site.json` |
| Name, photo, sidebar labels, social links | `config/hero.json` |
| Biography | `config/about.json` |
| News | `config/news.json` |
| Publications | `config/publications.json` |
| Paper preview pop-ups (optional) | `config/publication-previews.json` |
| Experience | `config/experience.json` |
| Education / awards (each can be switched off) | `config/education.json`, `config/awards.json` |
| Projects | `config/projects.json` |
| Related and daily paper recommendations | `config/paper-recommendations.json` |
| Theme colors | `config/theme.jsonc` |
| Images | `src/assets/` |

Publications take an optional `link` (Paper button), `pdfUrl` (in-page PDF reader), `code` (Code button) and `abstract` (makes the title open a preview). See [`config/README.md`](config/README.md) for every field.

## Local development

Node.js 22 or later.

```bash
npm install
npm run dev
```

| Command | Purpose |
| --- | --- |
| `npm run validate:config` | Check the configuration files |
| `npm run lint` | Lint the source |
| `npm test` | Run the automated tests |
| `npm run build` | Build the site into `dist/` |
| `npm run preview` | Serve the production build locally |

## Deployment

`.github/workflows/deploy-pages.yml` lints, tests, builds and deploys the `master` branch to GitHub Pages. In **Settings → Pages**, the source must be set to **GitHub Actions** (not "Deploy from a branch").

## License

The website code is derived from [Anleeno/anleeno-academic](https://github.com/Anleeno/anleeno-academic) (itself derived from [LucyLing24/longling](https://github.com/LucyLing24/longling)) and is available under the [MIT License](LICENSE), whose copyright notice is retained.

Personal content and media in this repository (biography, photos, publication figures, logos and other files in `config/` and `src/assets/`) belong to Bowen Cui and are not covered by the MIT license.
