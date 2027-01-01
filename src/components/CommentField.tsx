import { suggestionBody } from "../review";
import { useEffect, useRef, useState } from "react";
import { commentShortcut } from "../commentKeyboard";

/** Unsaved text stays in this field, outside workspace persistence and sync. */
export function CommentField({ id, body, suggestQuote, autoFocus, isNew = false, onEdit, onSave }: {
  suggestQuote?:string; projectId: string; id: string; body: string; autoFocus: boolean;
  onEdit: (id: string, body: string) => void;
  onSave?: () => void;
  isNew?: boolean;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const base = useRef(body);
  const composing = useRef(false);
  const [notice, setNotice] = useState("");
  const [canSave, setCanSave] = useState(Boolean(body.trim()));
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (autoFocus) input.current?.focus({ preventScroll: true }); }, [autoFocus, id]);
  useEffect(() => {
    const field = input.current;
    if (!field || body === base.current) return;
    if (field.value === base.current || field.value === body) {
      field.value = body; base.current = body;
      setCanSave(Boolean(body.trim())); setDirty(false); setNotice("");
    } else setNotice("This comment changed elsewhere. Copy your unsaved text before reopening it; the saved comment has not been replaced.");
  }, [body]);
  const [replacement,setReplacement]=useState<string>();
  const [length,setLength]=useState(body.length);
  const proposing=replacement!==undefined;
  const valid=proposing ? !!replacement.trim() && replacement!==suggestQuote && !replacement.includes("\x60\x60\x60") && length+suggestionBody("x",replacement).length-1<=6000 : canSave;
  function save() {
    const note = input.current?.value ?? "";
    if(!valid)return;
    const value = proposing ? suggestionBody(note,replacement) : note;
    if (composing.current || notice || !value.trim() || !isNew && value === body) return;
    if (body !== base.current && value !== body) {
      setNotice("This comment changed elsewhere. Your unsaved text is still here; reopen the comment before saving."); return;
    }
    onEdit(id, value); onSave?.();
  }
  return <>
    <textarea ref={input} aria-label="Review comment" data-comment-dirty={dirty || proposing || isNew && Boolean(body.trim()) ? "true" : undefined} placeholder="What needs attention?" maxLength={6000} rows={4} defaultValue={body}
      onKeyDown={event => { if (commentShortcut({ ...event, isComposing: event.nativeEvent.isComposing }) === "save") { event.preventDefault(); event.stopPropagation(); save(); } }}
      onChange={event => { setLength(event.currentTarget.value.length); setCanSave(Boolean(event.currentTarget.value.trim())); setDirty(event.currentTarget.value !== body); }}
      onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }} />
    {proposing && <label>Replace the quoted text with<textarea autoFocus aria-label="Suggested wording" rows={4} maxLength={6000} value={replacement} onChange={e=>setReplacement(e.target.value)} onKeyDown={e=>{if(commentShortcut({...e,isComposing:e.nativeEvent.isComposing})==="save"){e.preventDefault();e.stopPropagation();save()}}}/>{!valid&&<small>Change the wording and keep the full comment under 6,000 characters.</small>}</label>}
    {(isNew || dirty) && <div className="review-actions">{suggestQuote && <button onClick={()=>setReplacement(proposing?undefined:suggestQuote)}>{proposing?"Remove suggestion":"Suggest revision"}</button>}<button className="primary-button" title="Save comment (Ctrl+Enter)" disabled={!valid || Boolean(notice)} onClick={save}>{isNew ? "Save comment" : "Save changes"}</button></div>}
    {notice && <small role="status">{notice}</small>}
  </>;
}
