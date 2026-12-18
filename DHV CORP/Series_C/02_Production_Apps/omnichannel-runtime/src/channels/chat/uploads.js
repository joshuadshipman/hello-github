import React from 'react';

export interface QuickReplyOption {
  id: string;
  label: string;
  value?: string;
}

export interface QuickRepliesProps {
  options: QuickReplyOption[];
  disabled?: boolean;
  selectedId?: string | null;
  onSelect: (option: QuickReplyOption) => void;
}

export function QuickReplies({
  options,
  disabled = false,
  selectedId = null,
  onSelect,
}: QuickRepliesProps): JSX.Element | null {
  if (!options || options.length === 0) {
    return null;
  }

  return (
    <div className="omni-quick-replies" role="group" aria-label="Quick replies">
      {options.map((option) => {
        const isSelected = selectedId === option.id;
        const isDisabled = disabled || selectedId !== null;
        return (
          <button
            key={option.id}
            type="button"
            className={
              'omni-quick-reply' + (isSelected ? ' omni-quick-reply--selected' : '')
            }
            disabled={isDisabled}
            aria-pressed={isSelected}
            onClick={() => {
              if (isDisabled) {
                return;
              }
              onSelect(option);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export default QuickReplies;
```

```src/components/chat/FileUpload.tsx
import React, { useCallback, useRef, useState } from 'react';

export interface UploadConfig {
  enabled: boolean;
  maxSizeBytes: number;
  allowedTypes: string[];
}

export interface FileUploadProps {
  config: UploadConfig;
  onUpload: (file: File, onProgress: (percent: number) => void) => Promise<void>;
  disabled?: boolean;
}

export type UploadStatus = 'idle' | 'validating' | 'uploading' | 'success' | 'error';

export interface UploadState {
  status: UploadStatus;
  progress: number;
  error: string | null;
  fileName: string | null;
}

export function validateFile(file: File, config: UploadConfig): string | null {
  if (!config.enabled) {
    return 'Uploads are disabled.';
  }
  if (!file) {
    return 'No file selected.';
  }
  if (file.size > config.maxSizeBytes) {
    return `File exceeds maximum size of ${config.maxSizeBytes} bytes.`;
  }
  if (config.allowedTypes.length > 0) {
    const normalized = (file.type || '').toLowerCase();
    const allowed = config.allowedTypes.some((type) => {
      const candidate = type.toLowerCase();
      if (candidate.endsWith('/*')) {
        return normalized.startsWith(candidate.slice(0, -1));
      }
      return normalized === candidate;
    });
    if (!allowed) {
      return `File type "${file.type || 'unknown'}" is not allowed.`;
    }
  }
  return null;
}

export function FileUpload({ config, onUpload, disabled = false }: FileUploadProps): JSX.Element | null {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [state, setState] = useState<UploadState>({
    status: 'idle',
    progress: 0,
    error: null,
    fileName: null,
  });

  const reset = useCallback(() => {
    setState({ status: 'idle', progress: 0, error: null, fileName: null });
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }, []);

  const handleChange = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files && event.target.files[0];
      if (!file) {
        return;
      }

      setState({ status: 'validating', progress: 0, error: null, fileName: file.name });

      const validationError = validateFile(file, config);
      if (validationError) {
        setState({
          status: 'error',
          progress: 0,
          error: validationError,
          fileName: file.name,
        });
        return;
      }

      setState({ status: 'uploading', progress: 0, error: null, fileName: file.name });

      try {
        await onUpload(file, (percent: number) => {
          const clamped = Math.max(0, Math.min(100, Math.round(percent)));
          setState((prev) => ({ ...prev, progress: clamped }));
        });
        setState({ status: 'success', progress: 100, error: null, fileName: file.name });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed.';
        setState({ status: 'error', progress: 0, error: message, fileName: file.name });
      }
    },
    [config, onUpload],
  );

  if (!config.enabled) {
    return null;
  }

  const isBusy = state.status === 'uploading' || state.status === 'validating';
  const isDisabled = disabled || isBusy;

  return (
    <div className="omni-file-upload">
      <input
        ref={inputRef}
        type="file"
        className="omni-file-upload__input"
        style={{ display: 'none' }}
        disabled={isDisabled}
        onChange={handleChange}
      />
      <button
        type="button"
        className="omni-file-upload__button"
        disabled={isDisabled}
        onClick={() => {
          if (inputRef.current) {
            inputRef.current.click();
          }
        }}
      >
        {isBusy ? 'Uploading…' : 'Upload file'}
      </button>

      {state.status === 'uploading' && (
        <div
          className="omni-file-upload__progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={state.progress}
        >
          <div
            className="omni-file-upload__progress-bar"
            style={{ width: `${state.progress}%` }}
          />
          <span className="omni-file-upload__progress-label">{state.progress}%</span>
        </div>
      )}

      {state.status === 'success' && (
        <div className="omni-file-upload__success" role="status">
          Uploaded {state.fileName}
          <button type="button" className="omni-file-upload__reset" onClick={reset}>
            Clear
          </button>
        </div>
      )}

      {state.status === 'error' && (
        <div className="omni-file-upload__error" role="alert">
          {state.error}
          <button type="button" className="omni-file-upload__reset" onClick={reset}>
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

export default FileUpload;
```

```src/components/chat/__tests__/QuickReplies.test.tsx
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { QuickReplies, QuickReplyOption } from '../QuickReplies';

const options: QuickReplyOption[] = [
  { id: 'a', label: 'Option A' },
  { id: 'b', label: 'Option B' },
];

describe('QuickReplies', () => {
  it('renders nothing when there are no options', () => {
    const { container } = render(
      <QuickReplies options={[]} onSelect={jest.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders a button per option', () => {
    render(<QuickReplies options={options} onSelect={jest.fn()} />);
    expect(screen.getByText('Option A')).toBeInTheDocument();
    expect(screen.getByText('Option B')).toBeInTheDocument();
  });

  it('calls onSelect with the chosen option', () => {
    const onSelect = jest.fn();
    render(<QuickReplies options={options} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('Option A'));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(options[0]);
  });

  it('disables all buttons after a selection', () => {
    render(
      <QuickReplies options={options} selectedId="a" onSelect={jest.fn()} />,
    );
    expect(screen.getByText('Option A')).toBeDisabled();
    expect(screen.getByText('Option B')).toBeDisabled();
  });

  it('does not call onSelect when disabled', () => {
    const onSelect = jest.fn();
    render(<QuickReplies options={options} disabled onSelect={onSelect} />);
    fireEvent.click(screen.getByText('Option A'));
    expect(onSelect).not.toHaveBeenCalled();
  });
});
```

```src/components/chat/__tests__/FileUpload.test.tsx
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { FileUpload, UploadConfig, validateFile } from '../FileUpload';

const baseConfig: UploadConfig = {
  enabled: true,
  maxSizeBytes: 1024,
  allowedTypes: ['image/png', 'image/jpeg'],
};

function makeFile(name: string, type: string, size: number): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('validateFile', () => {
  it('rejects when uploads are disabled', () => {
    const file = makeFile('a.png', 'image/png', 10);
    expect(validateFile(file, { ...baseConfig, enabled: false })).toMatch(/disabled/i);
  });

  it('rejects oversized files', () => {
    const file = makeFile('a.png', 'image/png', 2048);
    expect(validateFile(file, baseConfig)).toMatch(/maximum size/i);
  });

  it('rejects disallowed types', () => {
    const file = makeFile('a.gif', 'image/gif', 10);
    expect(validateFile(file, baseConfig)).toMatch(/not allowed/i);
  });

  it('accepts valid files', () => {
    const file = makeFile('a.png', 'image/png', 10);
    expect(validateFile(file, baseConfig)).toBeNull();
  });

  it('supports wildcard type matching', () => {
    const file = makeFile('a.png', 'image/png', 10);
    expect(validateFile(file, { ...baseConfig, allowedTypes: ['image/*'] })).toBeNull();
  });
});

describe('FileUpload', () => {
  it('renders nothing when uploads are disabled', () => {
    const { container } = render(
      <FileUpload config={{ ...baseConfig, enabled: false }} onUpload={jest.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows an error for invalid files without calling onUpload', async () => {
    const onUpload = jest.fn();
    render(<FileUpload config={baseConfig} onUpload={onUpload} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = makeFile('a.gif', 'image/gif', 10);
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/not allowed/i);
    });
    expect(onUpload).not.toHaveBeenCalled();
  });

  it('reports progress and success for valid uploads', async () => {
    const onUpload = jest.fn(
      (_file: File, onProgress: (percent: number) => void) =>
        new Promise<void>((resolve) => {
          onProgress(50);
          onProgress(100);
          resolve();
        }),
    );
    render(<FileUpload config={baseConfig} onUpload={onUpload} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = makeFile('a.png', 'image/png', 10);
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Uploaded a.png/);
    });
    expect(onUpload).toHaveBeenCalledTimes(1);
  });

  it('shows an error when the upload rejects', async () => {
    const onUpload = jest.fn(() => Promise.reject(new Error('network down')));
    render(<FileUpload config={baseConfig} onUpload={onUpload} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = makeFile('a.png', 'image/png', 10);
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('network down');
    });
  });
});