# URL Shortener (Cloudflare Pages + Functions + KV)

    index.html
    functions/api/shorten.js
    functions/[code].js
    wrangler.toml.example

## Run locally
    npx wrangler pages dev . --kv LINKS

## Push to GitHub
Create an empty repository on GitHub, then:

    git init
    git add .
    git commit -m "URL shortener"
    git branch -M main
    git remote add origin https://github.com/YOUR_USER/url-shortener.git
    git push -u origin main

## Deploy
1. Cloudflare dashboard > Workers & Pages > Create application > Pages > import your Git repository.
2. Framework preset: None. Build command: empty. Output directory: /
3. Deploy.

## Bind KV
1. Storage & Databases > Workers KV > create a namespace, e.g. url-links.
2. Your Pages project > Settings > Bindings > Add > KV namespace.
3. Variable name: LINKS. Select the namespace.
4. Redeploy (Deployments > latest > Retry deployment).

## Custom domain
Pages project > Custom domains > Set up a domain, then follow the prompts.
A root domain must use Cloudflare nameservers; a subdomain can use a CNAME at another DNS host.

## Abuse protection
- Add a WAF rate limiting rule on your custom domain: URI path equals /api/shorten, block an IP that sends too many requests.
  The rule does not cover the *.pages.dev address.
- Before promoting it publicly, add Turnstile or Cloudflare Access.
- To remove a reported link, delete its key in the KV namespace.

## KV limits
- KV is eventually consistent. Two simultaneous requests could claim the same alias (last write wins).
  A new link can briefly show "not found". Use D1 or Durable Objects for strict uniqueness.
- Private address checks cover what is written in the URL, not where a domain name resolves.

## Customer domains (e.g. links.theirbrand.com)
For each customer:
1. Check that the domain really belongs to them.
2. Pages project > Custom domains > add links.theirbrand.com.
3. The customer adds a CNAME record: links -> your-project.pages.dev
4. In the KV namespace add key `domain:links.theirbrand.com`, value = a long random domain key.
5. Give that key to the customer only.

Do step 2 before step 3. A root domain (theirbrand.com) must use your Cloudflare nameservers.
Pages limits how many custom domains one project can have.
