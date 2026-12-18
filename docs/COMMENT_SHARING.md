# Share comments through the paper repository

Open Comments and expand **Share comments**. Download the open comments and
their replies, or choose **Save to Git folder** if the local paper is in a Git
checkout. This saves one JSON file under aw/comments/. Commit and push that
file with the normal Git workflow. The app does not commit or push on this action.
Keep a separate filename for each collaborator's export.

Repository sharing is optional and off by default. When creating a GitHub
repository in Aw, select **Share Aw comments with repository collaborators**
to include the configuration and the initial comment file. Existing repositories
can enable it from **Share comments → Save to Git folder**. The tracked
aw/comments/settings.json file lets another Aw installation recognize the choice.
Turn it off from the same panel to stop repository integration. Existing files
remain recoverable.

Cloning an enabled repository in Aw imports its shared comments after opening
the paper. An invalid bundle reports a notice while leaving the cloned paper
usable. For enabled repositories, the standard local repository Push refreshes the
comment file before committing, and Pull imports the received bundles into Aw.
**Read Git comments** also imports the repository's files on demand. Download and
individual-file import remain available regardless of repository configuration.

The file includes comment bodies, replies, saved quotations and the source
paragraphs needed to locate them. Check the destination repository's audience
before sharing. It excludes notebooks, prompts, model output, local filesystem
paths, settings and unrelated project records.

After pulling or downloading a collaborator's JSON, choose **Import comments**.
Aw previews how many comments will be added. Confirm **Import into Aw** to put
them in the review queue. Existing comments retain their local resolved/open
state. Competing body edits become separate versions. Reimporting unchanged
comments does not duplicate them. Quoted passages remain attached to their
original source file, even when the project has a different local Aw ID.
If the paper changed, the saved quote remains available for review.

For a repository on a paired desktop, open **Notebook → Git → Shared Aw
comments**. Check sharing, enable it for that repository, then choose **Review
comment update** and **Publish comments**. Publishing commits only the comment
bundle and its sharing settings. **Read desktop Git comments** imports received
files into the desktop Aw project; ordinary reading sync delivers the resulting
comments to the laptop. The desktop Pull action also imports enabled bundles.
The manuscript comment panel offers the same desktop controls when it detects
a paired project. No local repository or new background worker is needed.

A separate publication checkout can use different paths from the Aw manuscript.
Keep an explicit reviewed path map in private Aw device settings, never absolute
machine paths in the shared comment file. Export uses repository paths, and
import maps those back to the owning Aw project. Prefer current manuscript paths
over archive paths when publication provenance lists both.

## Agent commands

These work without an Aw server. Read the user's sharing scope first. Exporting
does not authorize publishing, pushing, or sharing private comments with another
audience.

~~~sh
node scripts/awComments.ts export --workspace HOME --project ID --root main.tex --file NEW-comments.json
node scripts/awComments.ts settings --workspace HOME --project ID --root main.tex
# Only enable this when the user chooses repository comment sharing.
node scripts/awComments.ts enable-repository --workspace HOME --project ID --root main.tex --commit
node scripts/awComments.ts save-repository --workspace HOME --project ID --root main.tex
# Inspect the destination and count. Then use the returned review hash.
node scripts/awComments.ts save-repository --workspace HOME --project ID --root main.tex --review HASH --commit
node scripts/awComments.ts import --workspace HOME --project ID --root main.tex --file collaborator-comments.json
# Inspect the preview. Commit requires its exact review hash.
node scripts/awComments.ts import --workspace HOME --project ID --root main.tex --file collaborator-comments.json --review HASH --commit
node scripts/awComments.ts read-repository --workspace HOME --project ID --root main.tex --commit
~~~

Keep all source edits and resolution decisions separate from comment import.
Run the existing desktop reading sync for comments after import when paired.
