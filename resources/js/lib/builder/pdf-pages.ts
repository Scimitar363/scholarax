import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { PrintableDocument } from '@/types/builder';

export type OpenPdf = { document: PDFDocumentProxy; missing: string[] };

let worker: Worker | null = null;

/** Load the PDF libraries, which are large and only needed for previews. */
async function load() {
    const [{ renderPdf }, reader, { default: workerUrl }] = await Promise.all([
        import('@/layouts/builder/pdf/render'),
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]);

    if (worker === null) {
        const script = await fetch(workerUrl).then((response) => {
            if (!response.ok) {
                throw new Error('Could not load PDF worker script.');
            }

            return response.text();
        });
        const blobUrl = URL.createObjectURL(
            new Blob([script], { type: 'text/javascript' }),
        );
        worker = new Worker(blobUrl, { type: 'module' });
        reader.GlobalWorkerOptions.workerPort = worker;
    }

    return { renderPdf, reader };
}

// One at a time, so a page of template previews does not freeze the browser.
let queue: Promise<unknown> = Promise.resolve();

/** Make the PDF of a document and open it for drawing. */
export function openPdf(
    source: PrintableDocument,
    isWanted: () => boolean,
): Promise<OpenPdf | null> {
    const result = queue.then(async () => {
        if (!isWanted()) {
            return null;
        }

        const { renderPdf, reader } = await load();
        const { file, missing } = await renderPdf(source);
        const document = await reader.getDocument({
            data: new Uint8Array(await file.arrayBuffer()),
        }).promise;

        return { document, missing };
    });
    queue = result.catch(() => undefined);

    return result;
}

/** Make the PDF of a document and hand it to the browser as a download. */
export async function downloadPdf(source: PrintableDocument): Promise<void> {
    const { renderPdf } = await load();
    const { file } = await renderPdf(source);
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${
        source.title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || 'Document'
    }.pdf`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
