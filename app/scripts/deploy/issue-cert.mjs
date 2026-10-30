/**
 * Issues (or renews) the Let's Encrypt certificate for vetrehabiran.org from the dev machine.
 * The server's datacenter cannot reach Let's Encrypt, so the ACME client runs here: it writes the
 * HTTP-01 challenge files to the server over SSH (nginx serves /var/www/acme-webphysio), then
 * installs the certificate at /etc/ssl/webphysio and reloads nginx after `nginx -t`.
 *
 *   node app/scripts/deploy/issue-cert.mjs [--staging]
 *
 * Needs: acme-client in D:\devtools\acme, D:\devtools\secrets\deploy.json ({ host, acmeEmail }), the root password in D:\devtools\secrets\vps-root.txt
 * (read by D:\devtools\ssh\askpass.sh). The ACME account key is kept in D:\devtools\secrets.
 * Certificates last 90 days: run it again every ~60 days.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(process.env.ACME_DIR ?? "D:/devtools/acme/");
const acme = require("acme-client");

// Server address and certificate e-mail stay outside the repository.
const DEPLOY = JSON.parse(readFileSync(process.env.DEPLOY_CONFIG ?? "D:/devtools/secrets/deploy.json", "utf8"));
const HOST = DEPLOY.host;
const DOMAINS = ["vetrehabiran.org", "www.vetrehabiran.org"];
const EMAIL = DEPLOY.acmeEmail;
const WEBROOT = "/var/www/acme-webphysio/.well-known/acme-challenge";
const ACCOUNT_KEY = "D:/devtools/secrets/acme-account.key";
const staging = process.argv.includes("--staging");

function ssh(command, input) {
  const r = spawnSync(
    "ssh",
    ["-o", "UserKnownHostsFile=D:/devtools/ssh/known_hosts", "-o", "PreferredAuthentications=password", `root@${HOST}`, command],
    {
      input: input ?? "",
      encoding: "utf8",
      env: { ...process.env, SSH_ASKPASS: "D:/devtools/ssh/askpass.sh", SSH_ASKPASS_REQUIRE: "force", DISPLAY: "x" },
    },
  );
  if (r.status !== 0) throw new Error(`ssh failed (${r.status}): ${r.stderr || r.stdout}`);
  return r.stdout;
}

const safe = (token) => {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new Error("unexpected token");
  return token;
};

async function main() {
  if (!existsSync(ACCOUNT_KEY)) writeFileSync(ACCOUNT_KEY, await acme.crypto.createPrivateKey());
  const client = new acme.Client({
    directoryUrl: staging ? acme.directory.letsencrypt.staging : acme.directory.letsencrypt.production,
    accountKey: readFileSync(ACCOUNT_KEY),
  });
  const [key, csr] = await acme.crypto.createCsr({ commonName: DOMAINS[0], altNames: DOMAINS });
  const cert = await client.auto({
    csr,
    email: EMAIL,
    termsOfServiceAgreed: true,
    challengePriority: ["http-01"],
    challengeCreateFn: async (_authz, challenge, keyAuthorization) => {
      ssh(`mkdir -p ${WEBROOT} && cat > ${WEBROOT}/${safe(challenge.token)}`, keyAuthorization);
    },
    challengeRemoveFn: async (_authz, challenge) => {
      ssh(`rm -f ${WEBROOT}/${safe(challenge.token)}`);
    },
  });
  if (staging) {
    console.log("staging certificate issued (not installed)");
    return;
  }
  ssh("mkdir -p /etc/ssl/webphysio && umask 077 && cat > /etc/ssl/webphysio/privkey.pem.new", key.toString());
  ssh("cat > /etc/ssl/webphysio/fullchain.pem.new", cert);
  console.log(
    ssh(
      "cd /etc/ssl/webphysio && mv privkey.pem.new privkey.pem && mv fullchain.pem.new fullchain.pem && chmod 600 privkey.pem && " +
        "openssl x509 -in fullchain.pem -noout -subject -enddate && nginx -t 2>&1 | tail -1 && systemctl reload nginx && echo nginx-reloaded",
    ),
  );
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
