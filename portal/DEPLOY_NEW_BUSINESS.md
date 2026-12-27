# Deploying the Business Trading & Inventory Portal

This portal is a **single-business reusable template** running at **\$0/month** on Cloudflare Free Tiers (Workers + D1 + R2 + Zero Trust Access with Google Sign-In).

You can deploy one isolated instance per business (e.g., `app.spiceflowinternational.com` for spices, `app.yourboutique.com` for apparel) from this exact same codebase.

---

## 1. Local Development

```powershell
cd portal
npm install
Copy-Item .dev.vars.example .dev.vars
npm run db:migrate:local
npm run build:client
npm run dev:worker
```

Open `http://127.0.0.1:8787` (or run `npm run dev:client` alongside `npm run dev:worker` for hot-reload at `http://localhost:5173`).

---

## 2. Provision Production Cloudflare Resources

1. Authenticate Wrangler with your Cloudflare account:
   ```powershell
   npx wrangler login
   ```
2. Create an isolated D1 database (use `--location apac` for Singapore/Southeast Asia):
   ```powershell
   npx wrangler d1 create my-business-portal-db --location apac
   ```
   Copy the returned `database_id` into `wrangler.jsonc` (or your business-specific `wrangler.<name>.jsonc`).
3. Create a private R2 bucket for receipt & logo uploads:
   ```powershell
   npx wrangler r2 bucket create my-business-portal-receipts
   ```
4. Apply the initial schema migration to remote D1:
   ```powershell
   npx wrangler d1 migrations apply my-business-portal-db --remote
   ```
5. Add your custom domain in `wrangler.jsonc`:
   ```jsonc
   "routes": [
     { "pattern": "app.your-domain.com", "custom_domain": true }
   ]
   ```

---

## 3. Configure Google Sign-In via Cloudflare Access (\$0)

### Step A — Google Cloud OAuth 2.0 Client (Free, No Billing Needed)
1. Go to [Google Cloud Console](https://console.cloud.google.com) → Create or select a project.
2. Open **APIs & Services → OAuth consent screen**:
   - User Type: **External**, Publishing Status: **Testing**
   - Add your email (e.g., `you@gmail.com`) under **Test users**.
3. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins: `https://<your-team>.cloudflareaccess.com`
   - Authorized redirect URIs: `https://<your-team>.cloudflareaccess.com/cdn-cgi/access/callback`
4. Copy the **Client ID** and **Client Secret**.

### Step B — Cloudflare Zero Trust Access Policy (Free up to 50 Users)
1. Open **Cloudflare Dashboard → Zero Trust → Settings → Authentication → Login methods → Add new → Google**, paste your Client ID & Secret, and save. *(Optional: keep One-time PIN enabled as a backup.)*
2. Go to **Access → Applications → Add an application → Self-hosted**:
   - Application domain: `app.your-domain.com`
   - Session duration: `7 days` or `30 days`
   - Policy: **Allow** → Include **Emails** → your authorized Gmail address.
3. Copy the application's **Application Audience (AUD) Tag** and your **Team Domain** (`<your-team>.cloudflareaccess.com`).

### Step C — Configure Worker Verification Vars & Deploy
Update `vars` in `wrangler.jsonc`:
```jsonc
"vars": {
  "CF_ACCESS_TEAM_DOMAIN": "your-team.cloudflareaccess.com",
  "CF_ACCESS_AUD": "<your-application-aud-tag>",
  "ALLOWED_EMAIL": "you@gmail.com"
}
```
Then deploy:
```powershell
npm run deploy
```

---

## 4. First-Time In-App Setup
1. Open `https://app.your-domain.com` and sign in with Google.
2. Go to **Profile & Master Data → Business Profile**:
   - Enter Company Name, Tagline, Phone/WhatsApp, Email, Website, UEN.
   - Upload your Company Logo (`PNG`/`SVG`/`WebP`/`JPG`).
   - Pick your Color Theme & Font Pairing.
   - Set Base Currency, Default Product Unit (`kg` / `piece` / `box`), and Logistics Labels.
3. Add your Products, Contacts, and optional Opening Stock / Opening Cash — and start recording!
