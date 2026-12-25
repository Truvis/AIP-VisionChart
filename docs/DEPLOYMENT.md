# Deployment

VisionChart runs in two ways, built from the same sources:

| | Offline file | Docker |
|---|---|---|
| What it is | one HTML file, opened from disk or any web server | a 14 MB image with the page and a small server |
| Storage | the browser it is open in, and files you export | the server's volume, with version history |
| Network | none; the page's policy forbids every request | only its own server |
| Good for | jump boxes, air-gapped sites, a quick drawing | several devices or people, keeping history |

## Offline file

Copy [`dist/visionchart.html`](../dist/visionchart.html) and open it. To host it, put it on any static web
server; it is still offline software, and each visitor's work stays in their own browser.

## Docker

```bash
docker compose up -d
```

```bash
docker compose logs visionchart
```

The first start prints a generated password once. Open <http://localhost:8080> and sign in.

Without Compose:

```bash
docker build -t visionchart .
```

```bash
docker run -d --name visionchart --restart unless-stopped \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --pids-limit 128 --log-opt max-size=10m --log-opt max-file=3 \
  -p 127.0.0.1:8080:8080 -v visionchart-data:/data visionchart
```

### Using it

- **Ctrl+S** saves the open diagram on the server. From then on changes are saved there by themselves, about
  two seconds after you stop editing. The status bar shows the version.
- **File → Diagrams on the server** opens, deletes and restores diagrams, and downloads a backup.
- **File → Version history** shows every version with a preview and what changed since. Restoring one adds a
  new version, so nothing is lost. Your autosaves within ten minutes are merged into one version; what
  someone else saved before you, and versions saved by hand or given a name, are never merged away.
- When two people edit the same diagram, the second save is not accepted blindly. You choose: load theirs,
  save yours as a copy, or replace theirs, which then stays in the history. It is not live co-editing.
- When the server is down you can keep working. The browser holds the changes and sends them later.

![The version history dialog: a list of versions on the left, a preview of the selected one on the right](screenshots/history.png)

### Settings

| Variable | Default | Meaning |
|---|---|---|
| `VC_PASSWORD` | generated | The shared password, at least 10 characters. |
| `VC_PASSWORD_FILE` | | Read the password from this file (Docker or Kubernetes secret). The server runs as user 65532, which must be able to read it. |
| `VC_AUTH` | `password` | `none` switches sign-in off. Only behind a proxy that signs people in; that proxy's name must be in `VC_ALLOWED_HOSTS`. |
| `VC_SECURE_COOKIE` | `0` | `1` when people reach the server over HTTPS. |
| `VC_ALLOWED_HOSTS` | any | Host names the server answers to, separated by commas. Without sign-in the default is: IP addresses and names that cannot be registered publicly (`localhost`, `nas`, `*.lan`, `*.local`, `*.internal`, `*.home`, `*.home.arpa`), because a web site could otherwise point its own name at your server. |
| `VC_MAX_MB` | `25` | Largest diagram accepted. The 256 MB memory limit above fits 25 MB; allow about four times this value plus 100 MB. |
| `VC_AUTOSAVE_MERGE_MINUTES` | `10` | Autosaves by the same person within this time become one version. |
| `VC_KEEP_AUTOSAVES` | `100` | Autosave versions kept per diagram. |
| `VC_ADDR`, `VC_DATA`, `VC_PAGE` | `:8080`, `/data`, `/app/visionchart.html` | Where it listens, stores and finds the page. |

To set a new password after one was generated, set `VC_PASSWORD`, or delete `password.json` from the volume
and restart.

### Behind a reverse proxy

The server speaks plain HTTP. Anywhere but on your own machine, put TLS in front of it. Caddy:

```
charts.example.lan {
    reverse_proxy visionchart:8080
}
```

nginx:

```nginx
location / {
    proxy_pass http://visionchart:8080;
    proxy_set_header Host $http_host;   # not $host, which drops the port
    client_max_body_size 30m;
}
```

and set `VC_SECURE_COOKIE=1` and `VC_ALLOWED_HOSTS=charts.example.lan`.

The server compares the address of the page with the `Host` header to refuse requests from other sites. If a proxy
changes that header, browsers that do not send `Sec-Fetch-Site` (Safari before 16.4, Firefox before 90) can open
diagrams but not sign in or save.

The brake on password guessing counts per client address. Behind a proxy every client has the proxy's
address, so eight wrong passwords within ten minutes pause sign-in for everyone. People who are signed in are
not affected. The server does not trust `X-Forwarded-For`, because it cannot know who set it.

### Updating

Get the new version, then build it and replace the container. The volume with the diagrams stays.

```bash
git pull
```

```bash
docker compose up -d --build
```

Without Compose, build the image, remove the old container with `docker rm -f visionchart` and run the same
`docker run` command as before.

- Diagrams, versions, the trash and the password are kept. The tests open a volume written by the first release.
- Everyone signs in again, because sign-ins live in memory only. A tab that was open meanwhile keeps its changes
  and stores them after signing in. Reload it to get the new page.
- Going back works as well: every release so far reads what a later one wrote. Download a backup first anyway.

### Backup and restore

**Download backup** in the server dialog gives a ZIP of all diagrams, versions and the trash. It is made while it
downloads: it needs no free space on the volume, and people can keep working.

To restore it, start VisionChart once so the volume exists, then unpack the ZIP into that volume from the folder the
ZIP is in. `--volumes-from` picks the right volume whatever it is called, and the files must belong to user 65532.
With Compose:

```bash
docker run --rm --volumes-from "$(docker compose ps -aq visionchart)" -v "$PWD:/backup:ro" alpine \
  sh -c 'cd /data && unzip -q -o /backup/visionchart-backup-2026-12-24.zip && chown -R 65532:65532 diagrams trash'
```

Without Compose:

```bash
docker run --rm --volumes-from visionchart -v "$PWD:/backup:ro" alpine \
  sh -c 'cd /data && unzip -q -o /backup/visionchart-backup-2026-12-24.zip && chown -R 65532:65532 diagrams trash'
```

Diagrams that are in the volume but not in the ZIP stay.

The volume holds plain files, so any volume backup works too:

```
/data/diagrams/<id>/meta.json          title, current version, list of versions
/data/diagrams/<id>/v/000012.json.gz   the diagram at version 12
/data/trash/<id>/                      deleted diagrams, until deleted for good
/data/gone/                            empty, except while something is being deleted for good
/data/password.json                    salted hash of a generated password
```

### API

JSON over `/api`, with the session cookie from `POST /api/login`.

| Request | Does |
|---|---|
| `GET /api/diagrams` | list |
| `POST /api/diagrams` `{doc, note}` | create |
| `GET /api/diagrams/{id}` | current document; its version is in `ETag` |
| `PUT /api/diagrams/{id}` `{doc, note, auto, own}` with `If-Match: <version>` | save; `409` if someone saved in between. An autosave (`auto`) replaces the autosave before it only with `own`: "that one was mine, too" |
| `GET /api/diagrams/{id}/versions`, `…/versions/{n}` | history, one version |
| `DELETE /api/diagrams/{id}` | move to the trash |
| `GET /api/trash`, `POST /api/trash/{id}/restore`, `DELETE /api/trash/{id}` | trash |
| `GET /api/backup` | ZIP |
| `GET /healthz` | `200` when the volume is writable; no sign-in. On a full disk still `200`, with `"disk full"` as status |

```bash
curl -c jar -H 'Content-Type: application/json' -d '{"password":"…"}' http://localhost:8080/api/login
```

## When the disk is full

Nothing that is stored gets damaged: a save either completes or leaves the version before it. The browser says that
the server's disk is full, keeps the work, and sends it again every 15 seconds. Everything can still be opened, and the
server also starts with a full disk, so you can make room in VisionChart itself: delete diagrams, then empty the trash.
For monitoring, watch the status text of `/healthz` or the free space of the volume.

## Security of the Docker deployment

**What it protects against.** Someone on the network without the password, a malicious web site open in the
same browser, and a crafted diagram, including one saved by another user.

**What it does not do.** There is one shared password: no accounts, no roles, no record of who changed what
beyond the client address in the log. Everyone who can sign in can read, change and delete everything.
Browsers send cookies to every port of a host name, so another service on the same name could see the session
cookie: give VisionChart a name of its own when you do not trust the other services.
Diagrams are stored unencrypted. Use a proxy with single sign-on in front, or full-disk encryption
underneath, when you need more.

| Measure | How |
|---|---|
| Closed by default | No password set means a random one is generated, never an open server. |
| Password | PBKDF2-HMAC-SHA256, 600,000 rounds, random salt. Eight wrong attempts per address, or 60 in total, in ten minutes pause sign-in. |
| Session | Random 256-bit token in an `HttpOnly`, `SameSite=Strict` cookie. The server keeps only its hash, in memory. Ends after 12 idle hours or 7 days, and at a restart. |
| Requests from other sites | Refused by `Sec-Fetch-Site` and `Origin`, reading included, and by requiring a JSON content type. |
| Overload | At most 500 connections and three large documents at a time; documents are not unpacked in memory. |
| Script injection | Every diagram is sanitised in the browser when it is opened, whoever saved it. Behind that, the Content Security Policy allows exactly one script, named by its hash. |
| File access | Ids are 16 hex digits, and files are opened through a handle that cannot leave the data directory. |
| Container | Built from scratch: no shell, no package manager. Runs as user 65532, needs no capabilities and no writable root file system. Go standard library only. |
| Log | JSON on standard output: sign-ins, failures, refused requests (30 lines a minute at most), creating, saving by hand, deleting, backups, damaged files. Never diagram contents, and never a password you set; the generated one is printed at the first start and stays in the log until the container is removed. |
