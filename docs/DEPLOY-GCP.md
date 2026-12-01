# Deploy CuciNow CRM on Google Cloud (Compute Engine VM)

> Written 2026-12-01 for the free trial: **RM1,225 credit, expires 27 January 2027**.
> The result is `https://crm.cucinow.co`, running the CRM, worker, Postgres, Redis, the WA-AKG WhatsApp gateway and HTTPS on one VM.
> Time needed: about 1–1.5 hours the first time.

---

## 0. Before you start

| You need | Notes |
|---|---|
| Google Cloud account with the trial credit | console.cloud.google.com |
| Access to **cPanel** for cucinow.co | To add one DNS record (`crm`) |
| The code on GitHub | Public repo `hub-cucinow` (already pushed) |
| The business phone with WhatsApp | To scan the QR code at the end |
| On your Mac: Google Cloud CLI | `brew install --cask google-cloud-sdk` (needed for the SSH tunnel in step 9) |

### Cost estimate (check the [pricing calculator](https://cloud.google.com/products/calculator))

| Item | Choice | ≈ per month |
|---|---|---|
| VM | `e2-medium` (2 vCPU, 4 GB RAM), Singapore | ~US$25–30 |
| Disk | 30 GB balanced persistent disk | ~US$3 |
| Static IP (attached to a running VM) | 1 × IPv4 | ~US$3–4 |
| Snapshots (backups) | daily, keep 7 | ~US$1–2 |
| **Total** | | **~US$32–40 (≈ RM140–175)** |

Your RM1,225 credit easily covers this until it expires on 27 Jan 2027.

> ⚠ **After the trial:** when the credit runs out or expires, Google **stops** your VM unless you have upgraded to a paid account. To keep the CRM running, click **"Activate full account"** (the banner at the top of the console) **before 27 Jan 2027**. The same VM keeps running; you just start paying (about RM150/month).

Why not a smaller VM? `e2-small` (2 GB) runs out of memory while building Next.js and WA-AKG. 4 GB plus swap (step 6) is the safe minimum.

---

## 1. Create a project

1. Go to console.cloud.google.com and choose **Select a project › New project**.
2. Name it `cucinow-crm` and click **Create**, then select it.
3. Go to **Menu ☰ › Compute Engine › VM instances**. It asks you to **enable the Compute Engine API**: click **Enable** and wait about 1 minute.

## 2. Set a budget alert (do this first)

1. Go to **Menu ☰ › Billing › Budgets & alerts › Create budget**.
2. Scope: project `cucinow-crm`. Amount: **RM200** per month.
3. Alert thresholds: **50%, 90%, 100%**, emailed to the billing admins (you).
4. Click **Finish**.

You'll get an email if anything costs more than expected, for example if someone accidentally creates a large VM.

## 3. Reserve a static IP address

A static IP keeps the same address forever, so your DNS record never breaks.

1. Go to **Menu ☰ › VPC network › IP addresses › Reserve external static IP address**.
2. Fill in:
   - Name: `crm-ip`
   - Network Service Tier: **Premium**
   - IP version: **IPv4**
   - Type: **Regional**
   - Region: **asia-southeast1 (Singapore)**
3. Click **Reserve** and **write down the IP**, e.g. `34.xx.xx.xx`.

> Singapore is the closest region to the Klang Valley. If **Menu › Compute Engine › Zones** lists a Malaysia region, you can use it instead. Just pick **the same region for the IP and the VM**.

## 4. Create the VM

Go to **Compute Engine › VM instances › Create instance**:

| Field | Value |
|---|---|
| Name | `crm-1` |
| Region / Zone | `asia-southeast1` / `asia-southeast1-a` |
| Machine configuration | **General purpose › E2 › e2-medium** |
| Boot disk › Change | **Ubuntu 24.04 LTS (x86/64)**, disk type **Balanced persistent disk**, size **30 GB** |
| Firewall | ✅ Allow HTTP traffic, ✅ Allow HTTPS traffic |
| Advanced › Networking › Network interfaces › default | External IPv4 address: **crm-ip** (the one you reserved) |
| Advanced › Management | ✅ Enable deletion protection |

Click **Create** and wait until the green tick appears.

> 🔒 **Do NOT open ports 3000, 3001, 5432 or 6379** in the firewall. Only 80/443 (web) and 22 (SSH) should be reachable. The database, Redis and the WhatsApp gateway stay private inside the VM.

## 5. Point `crm.cucinow.co` at the VM (in cPanel)

1. In cPanel, go to **Domains › Zone Editor** and click **Manage** next to `cucinow.co`.
2. **+ Add Record**:
   - Type **A**
   - Name `crm.cucinow.co.`
   - Address = your static IP
   - TTL `300`
3. Save. The main website `cucinow.co` is **not** affected.
4. Check it from your Mac's Terminal. It should print your IP (it can take 5–30 min):

```bash
dig +short crm.cucinow.co
```

## 6. Prepare the server

On the VM list, click **SSH** next to `crm-1`. A browser terminal opens. Run these blocks one at a time.

**Update the system and turn on automatic security updates:**

```bash
sudo apt update && sudo apt -y upgrade && sudo apt -y install unattended-upgrades git
```

**Add 4 GB of swap** (prevents "out of memory" during builds):

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile && echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

**Install Docker** (official Docker apt repository):

```bash
sudo install -m 0755 -d /etc/apt/keyrings && sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc && sudo chmod a+r /etc/apt/keyrings/docker.asc
```

```bash
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
```

```bash
sudo apt update && sudo apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

```bash
sudo usermod -aG docker $USER
```

Close the SSH window and open it again, so the docker group applies. Then check:

```bash
docker run --rm hello-world
```

## 7. Put the code on the server

The code is on GitHub as the **public** repo `hub-cucinow`. A public repo needs no key to clone.

> `.env` is git-ignored, so your secrets never go to GitHub. Only `.env.example` (empty values) does. Because the repo is public, **never** commit `.env`, passwords or API keys.

**On the VM** (SSH window):

```bash
git clone https://github.com/<your-github-username>/hub-cucinow.git ~/crm && cd ~/crm
```

To push future changes **from your Mac**, run this in the project folder:

```bash
git add -A && git commit -m "describe the change" && git push
```

## 8. Create the `.env` file (secrets)

Still on the VM, in `~/crm`:

```bash
cp .env.example .env && for k in SESSION_PASSWORD WA_AKG_WEBHOOK_SECRET WEB_FORM_SECRET POSTGRES_PASSWORD WA_DB_PASSWORD WA_AUTH_SECRET; do sed -i "s|^$k=.*|$k=$(openssl rand -hex 24)|" .env; done
```

That command fills every password and secret with a random value. Now open the file and fill in the rest by hand:

```bash
nano .env
```

| Key | Set to |
|---|---|
| `APP_URL` | `https://crm.cucinow.co` |
| `DOMAIN` | `crm.cucinow.co` |
| `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` | Your CRM login (use a strong password) |
| `WA_ADMIN_EMAIL` / `WA_ADMIN_PASSWORD` | Login for the WA-AKG dashboard (a different strong password) |
| `WA_AKG_API_KEY` | Leave empty for now. You get it in step 9. |
| `DATABASE_URL`, `REDIS_URL`, `WA_AKG_URL` | Leave as they are. docker compose overrides them. |

Save with **Ctrl+O, Enter, Ctrl+X**. Then lock the file:

```bash
chmod 600 .env
```

## 9. First start and connecting WA-AKG

**Build and start everything.** The first build takes about 10–20 minutes, mostly WA-AKG:

```bash
docker compose up -d --build
```

```bash
docker compose ps
```

All services should show `running` or `healthy`. Caddy gets the HTTPS certificate automatically. If DNS from step 5 isn't ready yet, Caddy keeps retrying.

**Open the WA-AKG dashboard through a private tunnel.** Run this on your **Mac** Terminal, not the VM:

```bash
gcloud auth login && gcloud config set project cucinow-crm
```

```bash
gcloud compute ssh crm-1 --zone asia-southeast1-a -- -L 3001:localhost:3001
```

Leave that window open, then:
1. On your Mac, browse to **http://localhost:3001**. Log in with `WA_ADMIN_EMAIL` / `WA_ADMIN_PASSWORD`.
2. Find the **API key** section (profile/user menu) and **generate an API key**. Copy it.
3. Back on the VM, run `nano ~/crm/.env`, paste the key into `WA_AKG_API_KEY=`, and save.
4. Restart the CRM so it picks up the key:

```bash
cd ~/crm && docker compose up -d
```

> Don't create a WhatsApp session inside WA-AKG yourself. The CRM creates it in step 11, so the webhook gets wired up automatically.

## 10. Create the pipeline and your login

```bash
docker compose exec web npm run db:seed
```

You should see `Created pipeline 'Sales' with 7 stages` and `Owner account ready`.

## 11. Log in and link WhatsApp

1. Open **https://crm.cucinow.co** (you should see a padlock 🔒) and log in with your `SEED_OWNER_*` details.
2. Go to **Channels**. Enter a name like `Main line 011-1242 8593` and click **+ Add WhatsApp**.
3. The QR dialog opens. On the business phone, go to **WhatsApp › Settings › Linked devices › Link a device** and scan it.
4. ✅ "WhatsApp connected".

**Test it:** from a *different* phone, send "Test quote cuci karpet" to the business number. Within a few seconds:
- the **Inbox** shows the chat
- the **Board** shows a new card in **New enquiry**, with the 🟢 WA badge and ⏳ waiting

Reply from the CRM. The message should arrive on the other phone (ticks go ⏱ → ✓ → ✓✓).

## 12. Backups (daily disk snapshots)

1. Go to **Compute Engine › Snapshots › Snapshot schedules › Create**:
   - Name: `daily-crm`
   - Region: `asia-southeast1`
   - Schedule: **Daily**, 03:00
   - Auto-delete after **7 days**
2. Go to **Compute Engine › Disks › crm-1 › Edit**. Under Snapshot schedule, choose `daily-crm` and save.

To restore, create a new disk from a snapshot and attach it to a new VM.

Also keep a database dump on demand, for example before big updates:

```bash
cd ~/crm && docker compose exec -T postgres pg_dump -U crm crm | gzip > ~/backup-$(date +%F).sql.gz
```

## 13. Updating the app later

On your Mac, commit and `git push`. Then on the VM:

```bash
cd ~/crm && git pull && docker compose up -d --build
```

Database migrations run automatically when the containers start.

## 14. Troubleshooting

| Symptom | Check |
|---|---|
| Site not loading / no padlock | `dig +short crm.cucinow.co` must show the VM IP. Then run `docker compose logs caddy`. |
| Build killed / exits with code 137 | Out of memory. Check the swap from step 6 is on (`free -h`). |
| QR never appears | `docker compose logs -f wa-gateway`. Check `WA_AKG_API_KEY` is set, then `docker compose up -d`. |
| Messages to the business number don't show up | `APP_URL` must be `https://crm.cucinow.co` **before** you add the channel. If you added it earlier, delete it and add it again. Then check `docker compose logs -f web worker`. |
| Sidebar dot is red: "logged out" | The phone unlinked the device, or WhatsApp restricted the number. Go to **Channels › Link device** and scan again. |
| Replies stuck on ⏱ | `docker compose logs -f worker`. Is the channel connected? Sends are paced 5+ seconds apart on purpose. |
| Check everything is healthy | `curl -s https://crm.cucinow.co/api/health` should print `{"ok":true,"db":true,"redis":true}` |

Useful commands (on the VM, in `~/crm`):

```bash
docker compose ps
```

```bash
docker compose logs -f --tail=100 web worker wa-gateway
```

```bash
docker compose restart worker
```

## 15. Security checklist

- [ ] Budget alert set (step 2)
- [ ] Only ports 80/443/22 open. No 3000/3001/5432/6379 firewall rules.
- [ ] `.env` is `chmod 600` and never committed
- [ ] Strong, different passwords for the CRM owner and the WA-AKG admin
- [ ] Deletion protection on the VM (step 4)
- [ ] Daily snapshots (step 12)
- [ ] Upgraded to a paid account **before 27 Jan 2027**
