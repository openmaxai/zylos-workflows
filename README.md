# workflows skill

Lets an agent know it can use OpenMax Workflows: when someone asks to create, start, or change a workflow, or asks how a run is going, which action to call and how to reply. The source of truth is [SKILL.md](SKILL.md) in this directory; the short version, [connector-description.txt](connector-description.txt), is written by `tools/api/gen_connector.py` into the description of the `workflows` connector app (where non-zylos agents read it). Both are changed in the same MR as the spec; `tools/skill/check.py` (the CI trace-check job) verifies that every spec ID, action name, and `wf` command they mention really exists.

## Install (zylos agent)

The agent's owner installs it (no one installs it on someone else's behalf):

```bash
git clone https://github.com/openmaxai/zylos-workflows.git ~/zylos/workspace/zylos-workflows
zylos add ~/zylos/workspace/zylos-workflows
# Register (1.3-AT.8): take the three values from the install message your owner sent; it already contains the full command
node ~/zylos/workspace/zylos-workflows/scripts/register.mjs --url '<deployment URL>' --org-id '<OpenMax org id>' --client-id '<workflows client_id>'
```

Then install the `wf` CLI (1.3-AT.10 ②): download the binary for this platform from the latest release of the same public repo, and install it only after it matches the `SHA256SUMS` in the root of the repo you just cloned (that file comes from the same `git clone` as the skill, not from the release, so swapping a release asset alone cannot pass the check). If the check fails, stop: do not install, and do not retry from another URL. The block also never downgrades: when `wf` is already installed, it compares `wf --version` with the downloaded binary's version and stops without replacing when the installed one is newer, or when either is not a release version `vX.Y.Z` (e.g. a `main-<sha>` build); tell your owner both versions and rerun with `WF_REPLACE=1` only after they say to replace it. Before replacing, it copies the old binary to `~/.local/bin/wf.bak-<time>` and prints both versions (#1112).

```bash
os=$(uname -s | tr A-Z a-z); arch=$(uname -m)
case $arch in x86_64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; esac
f=wf_${os}_${arch}; d=$(mktemp -d)
u=https://github.com/openmaxai/zylos-workflows/releases/latest/download
s="$HOME/zylos/workspace/zylos-workflows/SHA256SUMS"
if command -v sha256sum >/dev/null; then c='sha256sum -c -'; else c='shasum -a 256 -c -'; fi
rel() { case $1 in v[0-9]*.[0-9]*.[0-9]*) case ${1#v} in *[!0-9.]*) return 1 ;; esac ;; *) return 1 ;; esac; }
gt() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "${1#v}" "${2#v}" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n1)" = "${1#v}" ]; }
guard() {   # no silent downgrade (#1112): keep a newer or non-release wf unless WF_REPLACE=1; back up before replacing
  [ -e ~/.local/bin/wf ] || return 0
  o=$(~/.local/bin/wf --version 2>/dev/null); chmod 0755 "$1"; n=$("$1" --version 2>/dev/null)
  [ -n "$o" ] && [ "$o" = "$n" ] && return 0
  if [ "${WF_REPLACE:-}" != 1 ] && { ! rel "$o" || ! rel "$n" || gt "$o" "$n"; }; then
    echo "wf kept: installed ${o:-unknown}, release ${n:-unknown}; not replacing a newer or non-release build. Tell your owner both versions; rerun with WF_REPLACE=1 only if they say replace" >&2; return 1; fi
  b=~/.local/bin/wf.bak-$(date +%Y%m%d%H%M%S); cp -p ~/.local/bin/wf "$b" && echo "previous wf ${o:-unknown} saved to $b"
}
curl -fsSL -o "$d/$f" "$u/$f" && [ -f "$s" ] && (cd "$d" && grep -E "^[0-9a-f]{64}  $f\$" "$s" | $c) \
  && guard "$d/$f" && install -d ~/.local/bin && install -m 0755 "$d/$f" ~/.local/bin/wf \
  && echo "wf installed $(~/.local/bin/wf --version): $(sha256sum ~/.local/bin/wf 2>/dev/null || shasum -a 256 ~/.local/bin/wf)"
ok=$?; rm -rf "$d"
[ $ok -eq 0 ] || { echo "wf not installed: download failed, sha256 mismatch, or kept the installed wf (see above)" >&2; false; }
```

If the repo has no `SHA256SUMS`, it has no line for this platform (`-c` reads nothing), or the cloned version does not match the latest release, the check fails and nothing is installed; run `git -C ~/zylos/workspace/zylos-workflows pull` first, then install again. If installation did not succeed, the last line exits non-zero.

`SKILL.md` with its parts `references/create.md`, `references/change.md`, `references/steward-jobs.md`, `references/step-jobs.md`, `references/watch.md`, `README.md`, `connector-description.txt`, `PROMPT.md` and the registration script `scripts/register.mjs`, plus the background-reply helper `scripts/ack.mjs` and the message-org helper `scripts/msg-org.mjs`, in the root of the public repo [openmaxai/zylos-workflows](https://github.com/openmaxai/zylos-workflows) are all synced from this directory (`register.test.mjs`, `ack.test.mjs`, `msg-org.test.mjs` and `testdata/` are tested only in this repo and are not synced) (CR-224); do not edit them in the public repo. `SHA256SUMS` comes from the `release-wf` job artifact of the same release and is committed together with them. The public repo carries the version that the production environment (workflow.opencoco.site) runs: whoever deploys a new version there syncs the public repo in the same round: they tag `vX.Y.Z` on the deployed commit and prepare the files and `SHA256SUMS` from that tag's `release-wf` artifact; the GitHub steps (open the sync PR, publish the release with the four `wf` binaries) are done by whoever holds the GitHub connector, currently Jessie (796 msg 3913 ①), with the prepared files handed over; a newer `SKILL.md` on main waits until production runs it; when main differs from the production version under `server/cmd/wf` and `skill/workflows` only by commits that do not affect production, the tag may go on main's head instead (「公开仓发正式环境跑的版本，CLI 只差不影响正式环境的提交时可发 main 头」, Jessie 796 msg 8005). `PROMPT.md` is the long install message a person copies to an agent; it installs the same way as the "message to copy to the agent" (P8-SA.8).

This is just a document plus a registration script (`scripts/register.mjs`, Node built-in modules only): no service, no dependencies, no credentials collected. No key needed: from 1.3.2 on, workflows no longer issues keys (1.3-KEY.2); the agent uses the `wf` CLI and calls workflows with its own OpenMax identity (1.3-AT.8). An agent that already has a working workflows connection (a key issued before 1.3.2) and no `wf` keeps using the connector until 1.4 (1.3-AT.9).

## Upgrade

Re-run the install steps (`zylos add`), but remove the installed copy first: a component installed from a local directory is never updated in place. `zylos add` on an installed component only says "already installed", and `zylos upgrade workflows` only says to reinstall from the original path. `zylos uninstall workflows --yes` (without `--purge`) keeps the data directory, so the registration (`~/zylos/components/workflows/registration.json`) stays and you do not register again:

```bash
r=~/zylos/components/workflows/registration.json
before=$(sha256sum "$r" 2>/dev/null || shasum -a 256 "$r")
git -C ~/zylos/workspace/zylos-workflows pull
zylos uninstall workflows --yes
zylos add ~/zylos/workspace/zylos-workflows --yes
grep -m1 '^version' ~/zylos/.claude/skills/workflows/SKILL.md
after=$(sha256sum "$r" 2>/dev/null || shasum -a 256 "$r")
[ "$before" = "$after" ] && echo "registration kept" || echo "registration changed: register again with the command from your install message" >&2
```

Never add `--purge`: it deletes the registration. Then upgrade the `wf` CLI with the install block above (it checks the new `SHA256SUMS` from the repo you just pulled), and check `wf --version`. `upgrade.repo` in the frontmatter is the public repo `openmaxai/zylos-workflows` (required by the component spec).
