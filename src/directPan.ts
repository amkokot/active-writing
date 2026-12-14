/** Apply pixel deltas in delivery order. Keep subpixel movement, but never
 * carry overshoot at an edge into the next reversal. */
export function directPan(pane: HTMLElement) {
  let remainderX = 0, remainderY = 0, last = -Infinity;
  return (event: WheelEvent) => {
    if (event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || event.deltaMode !== 0 ||
        !(event.deltaX || event.deltaY)) return;
    const target = event.target;
    if (target !== pane && target instanceof Element && target.closest(
      'select,input,textarea:not(.literal-source-command),[role="listbox"],[role="menu"],pre,.reply-table-scroll,.katex-display,details[open]'
    )) return;
    event.preventDefault();
    if (event.timeStamp - last > 150) remainderX = remainderY = 0;
    last = event.timeStamp;
    const left = pane.scrollLeft, top = pane.scrollTop;
    const x = left + event.deltaX + remainderX, y = top + event.deltaY + remainderY;
    pane.scrollTo({left: x, top: y, behavior: 'instant'});
    const dx = x - pane.scrollLeft, dy = y - pane.scrollTop;
    remainderX = Math.abs(dx) < 1 && x > 0 && pane.scrollLeft < pane.scrollWidth - pane.clientWidth ? dx : 0;
    remainderY = Math.abs(dy) < 1 && y > 0 && pane.scrollTop < pane.scrollHeight - pane.clientHeight ? dy : 0;
  };
}
