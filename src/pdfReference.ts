import {createContext, type Dispatch, type SetStateAction} from "react";
import type {PDFDocumentProxy} from "pdfjs-dist";
import type {PreviewLocation} from "./types";

// Only the main preview owns the PDF worker, fonts and document lifetime.
export type PdfReference = {
  pdf: PDFDocumentProxy;
  url: string;
  target: PreviewLocation;
};
export const PdfReferenceContext = createContext<Dispatch<SetStateAction<PdfReference | undefined>> | undefined>(undefined);

export type PdfOwner = Pick<PdfReference,"pdf"|"url">;
export const PdfOwnerContext=createContext<Dispatch<SetStateAction<PdfOwner|undefined>>|undefined>(undefined);
