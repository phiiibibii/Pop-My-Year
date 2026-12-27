# Pop My Year

[Open Pop My Year](https://pop-my-year.pages.dev/)

Pop My Year is a New Year letter project that gives friends a way to reflect on the year, thank someone, and share a wish for the year ahead. Each letter stays sealed until midnight, then opens with a firework chosen by its sender.

## How it works

1. **Home** — Create a personal Pop My Year link and share it with friends.
2. **Make a Letter** — Answer “A message to make my year?” in your own words or use an optional guide question. Send the letter anonymously or sign your name, then preview and choose a firework for the reveal.
3. **My Letters** — See how many letters are waiting and count down to **January 1, 2027 at 00:00** in the link creator’s time zone. Open letters one at a time or play the remaining fireworks in sequence. Each letter adds one pop.

The site includes six animated firework choices and separate animated sky backgrounds for wide and phone layouts. Use **Save Story card** to download a vertical invitation image. Add your public invitation link as a link sticker when you post it, and keep your private inbox link for opening your letters later.

## Run locally

With Node.js 20 or newer, run `npm start` and open [localhost:3000](http://localhost:3000). The HTML, CSS, and JavaScript have no build dependencies. The local server stores test letters in the ignored `data/` directory.

## Deploy to Cloudflare Pages

The live site uses the `public/` directory, a Pages Function in `public/_worker.js`, and a D1 database. After signing in to Wrangler with access to the existing project, run the following from the repository root:

```sh
npx wrangler d1 migrations apply DB --remote
npx wrangler pages deploy public --project-name pop-my-year --branch main
```

For a separate deployment, create a Pages project and D1 database in your Cloudflare account. Update the project name and database settings in `wrangler.toml` before applying the migrations and deploying.

The [Figma design](https://www.figma.com/design/VnLSqj5TwkUy5ugaCpiFUN/Untitled?node-id=17-51) contains the desktop and mobile layouts. The font licenses are in `licenses/`.

## Contributors and task distribution

| Contributor | Responsibilities |
| --- | --- |
| **Althea Kaye Lava** | Design the Figma screens for Home, Make a Letter, and My Letters using the Aqua Splash palette. Design and build the firework previews and reveal animation, create the Instagram Story card, and check the mobile layout. |
| **Phebe De Galicia** | Set up the GitHub repository. Build link creation and sharing, letter submission with optional names, and the My Letters countdown and reveal flow. Integrate the firework choices and handle deployment. |

**Shared task** — Test the full flow on mobile, from creating a link and sending both anonymous and signed letters to verifying the midnight unlock and firework reveals.
