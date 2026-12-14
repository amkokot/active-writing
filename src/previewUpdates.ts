import type {CompileResult, ProjectDocument} from './types';

const pdfKeys = ['active', 'darkPdf', 'controlsTarget', 'compiling', 'jumpTarget', 'lens', 'focusedNodeId',
  'paragraphIds', 'hiddenNodeIds', 'onSyncToSource', 'onReference', 'onNavigateNode', 'onPdfSourcePosition'] as const;
type PreviewUpdateInputs = Partial<Record<typeof pdfKeys[number], unknown>> & {
  format: string; compileResult?: CompileResult; figureProject?: ProjectDocument;
};

const shallowEqual = (a: object | undefined, b: object | undefined) => a === b || !!a && !!b &&
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key =>
    Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));

/** A saved PDF does not depend on live prose. Navigation, build status and
 * controls still update; callback identities are stabilized by Preview. */
export function samePreviewContent<T extends PreviewUpdateInputs>(a: T, b: T): boolean {
  if (a.format !== 'pdf' || b.format !== 'pdf' || !a.compileResult?.success || !b.compileResult?.success ||
      !a.compileResult.pdfUrl || !b.compileResult.pdfUrl) return shallowEqual(a, b);
  return a.figureProject?.project.id === b.figureProject?.project.id &&
    a.figureProject?.project.researchCorpus === b.figureProject?.project.researchCorpus &&
    shallowEqual(a.compileResult, b.compileResult) &&
    pdfKeys
      .every(key => Object.is(a[key], b[key]));
}
