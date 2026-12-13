export type FileSaveMode = 'picker' | 'download' | 'cancelled';

interface WritableFileStream {
  write(data: Blob | string): Promise<void>;
  close(): Promise<void>;
}

interface FileHandle {
  createWritable(): Promise<WritableFileStream>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: Array<{
    description: string;
    accept: Record<string, string[]>;
  }>;
}

type SaveFilePicker = (options?: SaveFilePickerOptions) => Promise<FileHandle>;

export const saveTextFile = async (
  contents: string,
  fileName: string,
  mimeType: string,
  description: string,
  extension: string
): Promise<FileSaveMode> => {
  const picker = (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;

  if (picker) {
    try {
      const handle = await picker({
        suggestedName: fileName,
        types: [{
          description,
          accept: { [mimeType]: [extension] }
        }]
      });
      const writable = await handle.createWritable();
      await writable.write(new Blob([contents], { type: mimeType }));
      await writable.close();
      return 'picker';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
      console.warn('File picker save failed; falling back to browser download.', error);
    }
  }

  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return 'download';
};
