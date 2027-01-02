import {memo,useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {CircleHelp,Search,X} from "lucide-react";
import "./HelpGuide.css";

type Topic={title:string;items:[string,string,string?][]};
const topics:Topic[]=[
  {title:"Quick start",items:[
    ["Open a paper","Use the folder to choose a project. In the top bar, click the manuscript name to pick a pinned document, recent edit or slide deck.","Alt+9"],
    ["Read and edit","Double-click a PDF passage to edit the corresponding LaTeX. Press Esc to read full width, then again to return to the editor or comparison.","Esc"],
    ["Find a tool","Search by task or shortcut, or browse the groups. Try “notation”, “math shelf” or “revision coverage”.","Ctrl+Shift+P"],
    ["Leave a comment","Select text in the source or PDF first. With nothing selected, open your last comment instead.","Ctrl+M"],
    ["Discuss suggested wording","Select words in a suggested revision and comment on that selection. Save with Ctrl+Enter. Replies quote the selected words and stay in the same thread. Click marked wording to find its reply.","Ctrl+M"],
    ["Compile or save","In the manuscript, build the PDF. In a comment or reply, save what you wrote.","Ctrl+Enter"],
    ["Compare changes","Put an earlier copy beside the current one. Use the arrow beside Compare to choose which copy.","Alt+3"],
    ["Find your way","Search by heading or section number, including appendix numbers such as A.1.","Ctrl+K"]
  ]},
  {title:"Projects & files",items:[
    ["Start a project","Open Paper & files to create a project, add files or open a checkout. For a paper split across files, choose the root containing the document class.","Alt+9"],
    ["Recent and pins","The manuscript selector lists Recent and other recent changes. Pin the overview, research note, manuscript or slides you want to return to. Recent can follow changes even when you edited outside Aw."],
    ["Versions","Use New version for a separate TeX copy. Carry the notebook forward or start fresh. To check changes without making a copy, use Compare."],
    ["Find the actual file","Open the manuscript selector and choose the file location. The master is the file to compile. Included sections may contain only part of the text."],
    ["Recover a draft","Look in View → Saved work & recovery. If a save pauses, keep a copy of the draft and compare it with the file on disk before choosing what to retain.","Alt+V"]
  ]},
  {title:"Editing & navigation",items:[
    ["Contents","Choose a heading in the sidebar. Use the checkmarks to track sections you have reviewed. The preamble holds packages, macros and document settings.","Alt+7"],
    ["Find a section","Type a section number or title in the contents search. Use the exact number for a subsection.","Ctrl+K"],
    ["Scope","Choose all sections, one section or a moving block window. In section view, keep scrolling past an edge to move to the next section.","Alt+S"],
    ["Exit focus","Return to all sections from a focused passage or limited view.","Alt+X"],
    ["Source","Edit the complete .tex file, including its preamble, title and abstract. For included files, open Switch manuscript, choose Source file and click Edit source. PDF jumps follow the corresponding file."],
    ["Paragraphs","Enter inserts a source line. Press Enter twice to start a paragraph. Select any range to comment, search or pin a formula."],
    ["Select visible source","In the manuscript, select the source in the current view.","Ctrl+A"],
    ["Select a block","Select the paragraph at the caret.","Ctrl+Shift+A"],
    ["Save source","Aw saves automatically after a pause. Press Ctrl+S to save the open file immediately.","Ctrl+S"],
    ["Indent lines","Select text to indent or unindent the selected lines. Enter carries the current line’s indentation forward.","Tab / Shift+Tab"],
    ["Complete a reference","Inside citation, label or figure braces, show suggestions. Accept with Tab or Enter and dismiss with Esc.","Ctrl+Space"],
    ["Show in preview","Place the caret in the source and find that passage in the preview. After edits the nearest PDF match may be approximate.","Alt+6"],
    ["Proofs, themes and Turbo","Look under Advanced for focused passes. Proofs brings statements and proofs together. Themes groups related passages. Turbo advances through paragraphs and tracks progress as you move."]
  ]},
  {title:"Source tools",items:[
    ["Copy handoff for another chat","Open Review in Source tools or search for “agent”. With project access, Codex or Claude can inspect saved comments offline. Text only lets you choose excerpts for a web chat. In a notebook cell’s evidence menu, Copy cell handoff points to that cell."],
    ["Math shelf","Select text in a PDF or the editor, or place the cursor in an equation. Pin it to keep a copy visible. Linked titles return to the source. Pins stay in this tab and retain the original wording. Linked excerpts flag changes to the saved paragraph.","Ctrl+Shift+Y"],
    ["Revision coverage","In Comments, choose Revision coverage to see which open threads have edits in their quoted passage, edits nearby or unchanged text. Check uncertain locations manually. Only you resolve a thread."],
    ["Focus a comparison","Choose a category under Jump to in comparison controls. The arrows visit likely matches for formulas, proofs, statements, rewrites or review history. Other highlights stay visible.","Alt+R"],
    ["Quick preview","Hold Ctrl or ⌘ and hover over a label reference, citation or custom macro in the source. Release the key to dismiss."],
    ["Go to line","Enter a source line number.","Ctrl+G"],
    ["Select line","Select the current line. Use Select line in Source tools if your browser takes this shortcut.","Ctrl+L"],
    ["Move or duplicate lines","Move the current line or selected lines. Hold Shift to duplicate instead.","Alt+↑ / ↓"],
    ["Delete line","Delete a line or selected lines.","Ctrl+Shift+K"],
    ["Complete argument","Choose a label, citation key or figure inside an unfinished command.","Ctrl+Space"],
    ["Change environment","Place the caret in an environment name and select both matching names. Type once, then press Escape.","Ctrl+Shift+E"],
    ["Wrap selection","Wrap a selection in bold or emphasis.","Ctrl+B / Ctrl+I"],
    ["Open a file","Search Open TeX file in Source tools. Included files appear first. Turn on other files to see separate drafts too."],
    ["Find notation","Select a symbol and click the magnifier beside Comment. Enter and Shift+Enter cycle through passages, with likely definitions first. When a PDF is open, double-click in the search pane to bring the editor and main PDF there. Esc closes the finder.","Ctrl+Shift+F"],
    ["Recent notation","Open the clock in Find notation to revisit searches in this tab or check similar symbols, accents and indices."],
    ["Trace assumptions and references","In Source tools → Read, follow a result’s references through one additional result or proof. Check the argument to decide which assumptions it needs."],
    ["Mark a temporary place","Remember this location until you change manuscripts.","Alt+B"],
    ["Return to marked place","Press again to switch back.","Alt+J"],
    ["Check manuscript consistency","Look for missing citations, repeated definitions, unreferenced floats, hardcoded numbers and results without linked proofs. Use Check labels separately."],
    ["Reading checkpoint","Choose Changes since reading to save a local copy of the saved paragraphs. Mark changes individually or all at once. Clear checkpoint removes this copy."],
    ["Passage history","View earlier versions, related comments and existing locks. Expand Review current passage to lock or unlock wording for Aw writing proposals. In Comments, expand Compare passage to see the current wording."],
    ["Bookmarks and saved workspaces","Give a position a name in Source tools to revisit the editor, PDF or comparison and comment later in this browser."],
    ["Copy PDF as LaTeX","Select text on a single PDF page. Check approximate source matches before copying.","Ctrl+Alt+C"],
    ["PDF tools","Find PDF tools in Source tools to capture a rectangle, enlarge the page or use the presentation pointer. Alt+Left and Alt+Right follow PDF link history when the PDF is focused."],
    ["Multiple cursors","Alt-click to add a caret or select a word and add the next match. Type, paste, delete or move left and right together. Escape returns to one caret.","Ctrl+D"],
    ["Select all matches","Select up to 100 exact occurrences in this file. For more, use Find and replace.","Ctrl+Shift+D"],
    ["Fold passage","Fold selected text or the enclosing environment or section. Double-click a folded marker to expand it. Expand all before searching or adding cursors.","Ctrl+Shift+[ / ]"],
    ["Track file changes","Review changes since opening this file, restore a passage or set a checkpoint. Markers stay through autosaves. Once enabled, use F7 and Shift+F7 to navigate. Switching files or refreshing resets the checkpoint.","F7"],
    ["Source tools","Search commands from the manuscript, or open the magnifier on the main toolbar. Source jumps open the matching file.","Ctrl+Shift+P"],
    ["Go to definition","Place the caret inside a label key or a macro. A unique definition opens directly.","F12"],
    ["Open included file","Ctrl-click a literal \\input or \\include path, or put the caret there and press F12. Alt+Left returns to the parent file.","Ctrl+click / F12"],
    ["Find references","See the definition and direct uses in this manuscript. Expand a passage to preview its math.","Shift+F12"],
    ["Browse labels and macros","Choose Browse labels and macros in Source tools. Type to filter definitions, then use the arrow keys and Enter to jump."],
    ["Return to a source location","Step back or forward through source tool jumps.","Alt+← / →"],
    ["Rename","Preview and confirm a label or macro rename across included TeX files. Check custom references separately.","F2"],
    ["Find and replace","Search literal text or a regular expression. Select individual matches before saving. An empty replacement deletes the selected matches.","Ctrl+Shift+H"],
    ["Matching delimiter","Jump between matching braces, brackets or environment boundaries.","Ctrl+Shift+\\"],
    ["Check labels","Choose Check labels and references for duplicates, missing labels and labels without direct references."],
    ["Preview an equation","Select mathematics or place the caret in an equation to try it in a scratchpad. Choose Work beside the paper for a live preview while editing.","Ctrl+Shift+M"],
    ["Insert a snippet","Select text or place the caret, then choose Insert LaTeX snippet from Source tools."],
    ["Comment out lines","Add or remove LaTeX percent signs on selected lines.","Ctrl+/"]
  ]},
  {title:"PDF & layout",items:[
    ["Split or read","Toggle the side-by-side layout. Drag the divider to resize or double-click it to balance the panes.","Alt+1"],
    ["Return to the last layout","Esc closes an open reference or comments first. Otherwise alternate between full-width reading and your last editing or comparison layout.","Esc"],
    ["Follow a reference","Click a link in the current PDF to read the target alongside it. The editor stays open. Esc restores any comments you had open. Turn off Open PDF links beside the current page in Advanced to jump in place."],
    ["Second copy","Click the PDF page number and choose Open a second copy. Each copy scrolls independently. Use the page number to go directly to a page."],
    ["Zoom one pane","Point at the pane and pinch or scroll while holding Ctrl. Each pane has its own zoom.","Ctrl+scroll"],
    ["Preview format","Switch between fast rendered text and a compiled PDF. Check page breaks, fonts and floats in the PDF.","Alt+P"],
    ["Live equation preview","In Compile options, enable Live equation preview. Pause while editing a formula in split PDF view to check it. Unsupported expressions still need compilation.","Alt+C"],
    ["Fast editing","Fast paper editing and Fast slide editing use one TeX pass for manual and automatic edits after the first build. Use Compile full paper to settle numbering and references before sharing."],
    ["Compile","Build the PDF from the manuscript. A recovered PDF can still have errors. Open the warning indicator to check them before sharing.","Ctrl+Enter"],
    ["Compile options","Use the arrow beside Compile for build options and PDF download. Check the selected scope before exporting.","Alt+C"],
    ["LaTeX tools","Choose Fix build or Check PDF beside Compile. Open the reported line, correct the source and click Recheck. Check full paper for errors in temporary excerpts. Other messages and the build log expand below.","Alt+L"],
    ["Linked scrolling","Lock or unlock the two panes. Unlock to line up the passages yourself, then lock again.","Alt+5"]
  ]},
  {title:"Comments & review",items:[
    ["Open or annotate","Select text in either comparison PDF, the current PDF or the editor. Press Ctrl+M to comment on the selection. With no selection, open the panel.","Ctrl+M"],
    ["Toggle comments","Use the speech bubble. In Advanced, enable Keep preview beside comments for a third column.","Alt+4"],
    ["Find a thread","Use the panel arrows, search by wording or type a comment number and press Enter. Filter by section to work through one part at a time."],
    ["Jump to text","Go to the source and PDF without closing comments. Check the passage if the document has changed since the comment was written."],
    ["Save a comment or reply","Only saved text joins the thread. Closing the panel with Esc discards unsaved comment or reply text.","Ctrl+Enter"],
    ["Previous comment","From the reply field or focused comment panel, move back.","Shift+↑ / ←"],
    ["Next comment","Move forward from the reply field or panel. In ordinary source text, Shift and the arrows select text.","Shift+↓ / →"],
    ["Resolve","Resolve from any reply to close the original comment and all replies, then move to the next visible thread. The original comment stays above the reply you are reading. Check filters and the count before using bulk resolve."]
  ]},
  {title:"Compare versions",items:[
    ["Switch to Compare","Replace the editor with an earlier version. The current manuscript stays on the right in split view. Press again to edit.","Alt+3"],
    ["Choose a baseline","Open comparison controls. Choose an earlier save, a review point or an available Git revision. More comparison options lets you compare different files.","Alt+R"],
    ["Track a writing pass","Choose Mark start before a series of edits. Name the starting point so you can compare the whole pass later."],
    ["Read the changes","Use the previous and next change arrows to step through differences. Toggle PDF or TeX for the earlier copy. Lock scrolling once the pages align.","Alt+5"],
    ["Open a PDF comment","Click the highlighted text to open its thread. Double-click to edit the source. Where highlights overlap, the comment takes priority over a wording preference."],
    ["Keep a preferred wording","Click a red or green change to mark a preference for revision. A stronger highlight shows the choice. Click again to remove it. The manuscript stays unchanged."],
    ["Edit during review","Double-click the current PDF to open the corresponding source. Return to Compare when ready. Use the comments button to review threads alongside both copies."]
  ]},
  {title:"Notebook & experiments",items:[
    ["Ask about a passage","Select a passage and open Ask. Keep the question and its response in the notebook. Use passage links to return to the manuscript.","Alt+A"],
    ["Organize notes","Open Notebook. Expand a conversation, pin a result, reorder entries or file older work away. Look for linked passages on individual entries."],
    ["Run an experiment","Add a Python cell or import a Jupyter notebook. Read code before running it. Execution needs an available Python environment. Saved outputs can be read without rerunning."],
    ["Explore results","Use tables and interactive plots to inspect individual observations. Pin a display beside your notes to keep it visible as you work."],
    ["Monitor runs","Open Experiments to see reported progress and recent output across projects. Only jobs connected to the experiment feed appear here."],
    ["Share a notebook","Export a Jupyter notebook for editable cells or a PDF for reading. Review saved outputs before sharing."]
  ]},
  {title:"Inbox, Git & sharing",items:[
    ["Project Git","Use the branch icon beside the inbox to check GitHub, pull, review edits or push without leaving the manuscript.","Alt+G"],
    ["Research inbox","Check activity from watched repositories and personal notes. Ctrl-click the inbox icon to open it in a separate tab. Mark items seen to clear badges.","Alt+I"],
    ["Pull changes","For a connected repository, check the project and branch in Git before pulling. Use Compare to inspect the incoming file against your working copy."],
    ["Send edits","Saving in Aw changes your local files. Review the files to include, commit the edits and push to share them. Comment sharing is optional for collaborators using Aw."],
    ["Paired devices","If desktop sync is configured, check Sync for outstanding transfers or conflicts. Sync between your devices is separate from publishing Git commits."],
    ["Download","Use the download menu for a PDF or a source ZIP. For Overleaf, upload the source ZIP and select the master TeX file."]
  ]},
  {title:"Appearance & controls",items:[
    ["Light and dark","Switch the workspace theme. Appearance is remembered across refreshes and shared with other Aw tabs and local project windows in this browser. Under Advanced, choose whether the PDF follows Aw or keeps a fixed appearance.","Alt+8"],
    ["Adjust readability","Use the top bar settings to choose a palette, interface size, editor typeface and syntax colors. Your LaTeX file is unaffected."],
    ["View menu","Open editor appearance, passage links, saved work and recovery.","Alt+V"],
    ["Toolbar controls","Show or hide the additional toolbar controls.","Alt+0"],
    ["Help & shortcuts","Open this guide. Search by task or key combination. Esc closes the guide.","Alt+H"]
  ]}
];

export const HelpGuide=memo(function HelpGuide(){
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false),[section,choose]=useState(0),[query,search]=useState("");
  const shortcuts=section===-1;
  const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown=!open?[]:topics.map((topic,i)=>({...topic,items:topic.items.filter(([name,body,keys])=>{
    if(terms.length)return terms.every(word=>[topic.title,name,body,keys].join(" ").toLowerCase().includes(word));
    return shortcuts?i>0&&keys:i===section;
  })})).filter(t=>t.items.length);
  useEffect(()=>{
    if(!open)return;
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[open]);
  function select(index:number){choose(index);search("")}
  return <>
    <button className="research-inbox-trigger aw-help-trigger" type="button" aria-label="Help and shortcuts" aria-keyshortcuts="Alt+H" aria-haspopup="dialog" title="Help and shortcuts · Alt+H" onClick={()=>setOpen(true)}><CircleHelp size={16}/></button>
    {open&&createPortal(<dialog className="aw-guide" ref={dialog} aria-label="Active Writing help" onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();setOpen(false)}} onClick={e=>{if(e.target===e.currentTarget)setOpen(false)}}>
      <header><strong>Active Writing help</strong><label><Search size={15}/><input autoFocus aria-label="Search help" placeholder="Search features or shortcuts" value={query} onChange={e=>search(e.target.value)}/></label>
        <button aria-label="Close help" onClick={()=>setOpen(false)}><X size={17}/></button></header>
      <div className="aw-guide-layout">
        <nav aria-label="Help topics">{["Keyboard shortcuts",...topics.map(t=>t.title)].map((t,i)=><button key={t} aria-pressed={!terms.length&&section===i-1} onClick={()=>select(i-1)}>{t}</button>)}</nav>
        <div className="aw-guide-pages" key={section+"/"+query} tabIndex={0}>
          {!shown.length&&<p>No matches. Try “PDF”, “comment” or “Alt”.</p>}
          {shown.map(t=><section key={t.title}><h2>{t.title}</h2>{t.items.map(([label,body,keys])=><article key={label}>
            <div><strong>{label}</strong>{keys&&<kbd>{keys}</kbd>}</div>
            {(!shortcuts||terms.length>0)&&<p>{body}</p>}
          </article>)}</section>)}
        </div>
      </div>
    </dialog>,document.querySelector(".app-shell")??document.body)}
  </>
})
