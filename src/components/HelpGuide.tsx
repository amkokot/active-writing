import {memo,useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {CircleHelp,Search,X} from "lucide-react";
import "./HelpGuide.css";

type Topic={title:string;items:[string,string,string?][]};
const topics:Topic[]=[
  {title:"Quick start",items:[
    ["Open a paper","Use the folder to choose a project. In the top bar, click the manuscript name to pick a pinned document, recent edit or slide deck.","Alt+9"],
    ["Read and edit","Double-click a PDF passage to edit the corresponding LaTeX. Press Esc to read full width, then again to return to the editor or comparison.","Esc"],
    ["Leave a comment","Select text in the source or PDF first. With nothing selected, open your last comment instead.","Ctrl+M"],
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
    ["Plain LaTeX","Switch between the structured editor and literal file contents. Use plain text to inspect a missing command, title or environment.","Alt+2"],
    ["Paragraphs","Enter inserts a source line. Press Enter twice to start a paragraph. Click a block to reveal its tools or select across passages to work on a range."],
    ["Select visible source","In the manuscript, select the source in the current view.","Ctrl+A"],
    ["Select a block","In the structured editor, select just the active block.","Ctrl+Shift+A"],
    ["Complete a reference","Inside citation, label or figure braces, show suggestions. Accept with Tab or Enter and dismiss with Esc.","Ctrl+Space"],
    ["Show in preview","Place the caret in the source and find that passage in the preview. After edits the nearest PDF match may be approximate.","Alt+6"],
    ["Proofs, themes and Turbo","Look under Advanced for focused passes. Proofs brings statements and proofs together. Themes groups related passages. Turbo advances through paragraphs and tracks progress as you move."]
  ]},
  {title:"Source tools",items:[
    ["Multiple cursors","In Plain TeX, Alt-click to add a caret or select a word and add the next match. Type, paste, delete or move left and right together. Escape returns to one caret.","Ctrl+D"],
    ["Select all matches","Select up to 100 exact occurrences in this file. For more, use Find and replace.","Ctrl+Shift+D"],
    ["Fold passage","In Plain TeX, fold selected text or the enclosing environment or section. Double-click a folded marker to expand it. Expand all before searching or adding cursors.","Ctrl+Shift+[ / ]"],
    ["Track file changes","In Plain TeX, review changes since opening this file, restore a passage or set a checkpoint. Markers stay through autosaves. Once enabled, use F7 and Shift+F7 to navigate. Switching files or refreshing resets the checkpoint.","F7"],
    ["Source tools","Search commands from the manuscript, or open More controls → Source tools. Source jumps open Plain TeX.","Ctrl+Shift+P"],
    ["Go to definition","Place the caret inside a label key or a macro. A unique definition opens directly.","F12"],
    ["Find references","See the definition and direct uses in this manuscript. Expand a passage to preview its math.","Shift+F12"],
    ["Browse labels and macros","Choose Browse labels and macros in Source tools. Type to filter definitions, then use the arrow keys and Enter to jump."],
    ["Return to a source location","Step back or forward through source tool jumps.","Alt+← / →"],
    ["Rename","Preview and confirm a label or macro rename across included TeX files. Check custom references separately.","F2"],
    ["Find and replace","Search literal text or a regular expression. Select individual matches before saving. An empty replacement deletes the selected matches.","Ctrl+Shift+H"],
    ["Matching delimiter","Jump between matching braces, brackets or environment boundaries.","Ctrl+Shift+\\"],
    ["Check labels","Choose Check labels and references for duplicates, missing labels and labels without direct references."],
    ["Preview an equation","Select mathematics or place the caret in an equation to experiment with its rendering in a scratchpad.","Ctrl+Shift+M"],
    ["Insert a snippet","In Plain TeX, select text or place the caret, then choose Insert LaTeX snippet from Source tools."],
    ["Comment out lines","Add or remove LaTeX percent signs on selected lines in Plain TeX.","Ctrl+/"]
  ]},
  {title:"PDF & layout",items:[
    ["Split or read","Toggle the side-by-side layout. Drag the divider to resize or double-click it to balance the panes.","Alt+1"],
    ["Return to the last layout","Esc closes an open reference or comments first. Otherwise alternate between full-width reading and your last editing or comparison layout.","Esc"],
    ["Follow a reference","Click a link in the current PDF to read the target alongside it. The editor stays open. Esc restores any comments you had open. Turn off Open PDF links beside the current page in Advanced to jump in place."],
    ["Second copy","Click the PDF page number and choose Open a second copy. Each copy scrolls independently. Use the page number to go directly to a page."],
    ["Zoom one pane","Point at the pane and pinch or scroll while holding Ctrl. Each pane has its own zoom.","Ctrl+scroll"],
    ["Preview format","Switch between fast rendered text and a compiled PDF. Check page breaks, fonts and floats in the PDF.","Alt+P"],
    ["Compile","Build the PDF from the manuscript. A recovered PDF can still have errors. Open the warning indicator to check them before sharing.","Ctrl+Enter"],
    ["Compile options","Use the arrow beside Compile for build options and PDF download. Check the selected scope before exporting.","Alt+C"],
    ["LaTeX tools","Open the LaTeX menu for source and compilation diagnostics. Start with the first error because it can cause later ones.","Alt+L"],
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
