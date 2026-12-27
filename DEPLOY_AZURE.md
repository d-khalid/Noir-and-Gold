# Deploying Noir & Gold to Azure App Service (Free F1) + Supabase

The NestJS backend serves both the built React frontend (`noir-and-gold-frontend/dist`) and the `/api` routes from a single Azure App Service Linux instance.

## 1. Create the Azure App Service (~2 minutes)

In the [Azure Portal](https://portal.azure.com):

1. Go to **App Services** → **Create** → **Web App**.
2. Configure:
   - **Publish:** Code
   - **Runtime stack:** `Node 22 LTS`
   - **Operating System:** `Linux`
   - **Region:** Pick the region closest to your Supabase project
   - **Pricing plan:** `Free F1` (or `Basic B1` if you want Always On / custom domains)
3. Click **Review + create** → **Create**.

## 2. Configure Environment Variables & Startup Command (~2 minutes)

Open your new Web App in Azure Portal → **Settings** → **Environment variables** → **App settings**, and add:

| Name | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `SCM_DO_BUILD_DURING_DEPLOYMENT` | `false` |
| `DATABASE_URL` | Your Supabase **Session pooler** URI (`postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`) |
| `DATABASE_SSL` | `true` |
| `DATABASE_SSL_REJECT_UNAUTHORIZED` | `false` *(or keep `true` and set `DATABASE_SSL_CA` to Supabase's root CA PEM)* |
| `JWT_SECRET` | A long random secret (`node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`) |
| `FRONTEND_URL` | `https://<your-app-name>.azurewebsites.net` |
| `ADMIN_EMAIL` | Your admin login email *(optional, creates admin on first boot)* |
| `ADMIN_PASSWORD` | Your admin password *(required if `ADMIN_EMAIL` is set)* |

> **Important (Supabase + Azure):** Use Supabase's **Session pooler** connection string (**Connect → Session pooler**, port `5432`, host `*.pooler.supabase.com`). Azure App Service uses IPv4 outbound by default, whereas Supabase's direct `db.<ref>.supabase.co` host is IPv6-only on the free tier. URL-encode any special characters in your DB password.

Optional settings (if using payments or email):
- **Safepay:** `SAFEPAY_ENVIRONMENT=sandbox`, `SAFEPAY_API_KEY`, `SAFEPAY_SECRET_KEY`, `SAFEPAY_WEBHOOK_SECRET`, `SAFEPAY_RETURN_ORIGIN=https://<your-app-name>.azurewebsites.net`
- **Stripe:** `STRIPE_PUBLISHABLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- **EmailJS:** `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`

Click **Apply**, then go to **Settings** → **Configuration** → **General settings**:
- Set **Startup Command** to:
  ```
  node noir-and-gold-backend/dist/main
  ```
- Click **Save**.

## 3. Connect GitHub Actions & Deploy (~2 minutes)

1. In your Azure Web App → **Overview**, click **Download publish profile** (if disabled, first enable **SCM Basic Auth Publishing Credentials** under **Settings → Configuration → General settings** and save).
2. In your GitHub repo (`Susheer-hehe/Noir-and-Gold`) → **Settings** → **Secrets and variables** → **Actions**, add two **Repository secrets**:
   - `AZURE_WEBAPP_NAME` — your Azure Web App name (without `.azurewebsites.net`)
   - `AZURE_WEBAPP_PUBLISH_PROFILE` — full XML contents of the downloaded `.PublishSettings` file
3. Commit and push these changes to `main`:
   ```bash
   git add .
   git commit -m "Prepare Azure App Service and Supabase deployment"
   git push origin main
   ```
4. Watch the **Deploy Noir & Gold to Azure App Service** workflow under the **Actions** tab.

## 4. Verify

- Open `https://<your-app-name>.azurewebsites.net/api/health` — should return `{"success":true,"data":{"status":"ok","application":"NOIR & GOLD API",...}}`.
- Open `https://<your-app-name>.azurewebsites.net` — the Noir & Gold app loads, and database migrations + initial catalog seeding run automatically on first startup.
- If anything fails on startup, check **Monitoring → Log stream** in the Azure Portal.
