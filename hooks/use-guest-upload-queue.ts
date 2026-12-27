"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { postGuestEventSingleFile } from '@/lib/guest-upload-file';
import type { UploadPolicyErrorCode } from '@/lib/upload-policy-codes';

export type QueuedUploadStatus = 'pending' | 'uploading' | 'processing' | 'completed' | 'error';

export interface QueuedUploadFile {
  id: string;
  file: File;
  preview: string;
  status: QueuedUploadStatus;
  progress: number;
  errorMessage?: string;
}

export interface GuestUploadPolicyError {
  code: UploadPolicyErrorCode;
  message: string;
}

export interface GuestUploadRequestMeta {
  uploaderName?: string;
  uploaderEmail?: string;
  passcode?: string;
}

export interface UseGuestUploadQueueOptions {
  eventId: string;
  getMeta: () => GuestUploadRequestMeta;
  onAllCompleted?: () => void;
}

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;

export function useGuestUploadQueue({
  eventId,
  getMeta,
  onAllCompleted,
}: UseGuestUploadQueueOptions) {
  const [uploadedFiles, setUploadedFiles] = useState<QueuedUploadFile[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [policyApiError, setPolicyApiError] = useState<GuestUploadPolicyError | null>(null);

  const filesRef = useRef<QueuedUploadFile[]>(uploadedFiles);
  filesRef.current = uploadedFiles;

  // Revoke any remaining object URLs when the component unmounts.
  useEffect(() => {
    return () => {
      for (const item of filesRef.current) {
        URL.revokeObjectURL(item.preview);
      }
    };
  }, []);

  const handleFiles = useCallback((files: File[]) => {
    const validFiles = files.filter((file) => {
      const isValidType = file.type.startsWith('image/') || file.type.startsWith('video/');
      const isValidSize = file.size <= MAX_FILE_SIZE_BYTES;

      if (!isValidType) {
        toast.error(`${file.name} is not a valid image or video file`);
        return false;
      }

      if (!isValidSize) {
        toast.error(`${file.name} is too large. Maximum size is 50MB`);
        return false;
      }

      return true;
    });

    if (validFiles.length === 0) return;

    const newFiles: QueuedUploadFile[] = validFiles.map((file) => ({
      id: `${Date.now()}-${Math.random()}`,
      file,
      preview: URL.createObjectURL(file),
      status: 'pending',
      progress: 0,
    }));

    setUploadedFiles((prev) => [...prev, ...newFiles]);
  }, []);

  const handleFileSelect = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const files = event.target.files;
      if (files) {
        handleFiles(Array.from(files));
      }
      // Reset the input value so selecting the same file again triggers onChange.
      event.target.value = '';
    },
    [handleFiles]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragActive(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragActive(false);
      handleFiles(Array.from(e.dataTransfer.files));
    },
    [handleFiles]
  );

  const removeFile = useCallback((id: string) => {
    setUploadedFiles((prev) => {
      const fileToRemove = prev.find((f) => f.id === id);
      if (fileToRemove) {
        URL.revokeObjectURL(fileToRemove.preview);
      }
      return prev.filter((f) => f.id !== id);
    });
  }, []);

  const clearPolicyError = useCallback(() => {
    setPolicyApiError(null);
  }, []);

  const runSequentialUploads = useCallback(
    async (targets: QueuedUploadFile[]) => {
      if (targets.length === 0 || !eventId) return;

      setIsSubmitting(true);
      setPolicyApiError(null);

      let state = filesRef.current.map((f) => ({ ...f }));
      let stoppedOnPolicy = false;

      try {
        const meta = getMeta();
        for (const fileItem of targets) {
          const idx = state.findIndex((f) => f.id === fileItem.id);
          if (idx < 0) continue;

          state = state.map((f, i) =>
            i === idx
              ? { ...f, status: 'uploading' as const, progress: 0, errorMessage: undefined }
              : f
          );
          setUploadedFiles(state);

          const result = await postGuestEventSingleFile(eventId, fileItem.file, meta);

          if (result.ok) {
            state = state.map((f, i) =>
              i === idx
                ? { ...f, status: 'completed' as const, progress: 100, errorMessage: undefined }
                : f
            );
          } else {
            if (result.policyError) {
              setPolicyApiError({
                code: result.policyError.code,
                message: result.policyError.message,
              });
              toast.error(result.message);
              state = state.map((f, i) =>
                i === idx
                  ? {
                      ...f,
                      status: 'error' as const,
                      progress: 0,
                      errorMessage: result.message,
                    }
                  : f
              );
              setUploadedFiles(state);
              stoppedOnPolicy = true;
              break;
            }
            state = state.map((f, i) =>
              i === idx
                ? {
                    ...f,
                    status: 'error' as const,
                    progress: 0,
                    errorMessage: result.message,
                  }
                : f
            );
          }
          setUploadedFiles(state);
        }

        const everyoneDone = state.length > 0 && state.every((f) => f.status === 'completed');
        if (everyoneDone) {
          onAllCompleted?.();
        } else if (!stoppedOnPolicy) {
          const failed = state.filter((f) => f.status === 'error').length;
          if (failed > 0) {
            toast.error(
              failed === 1
                ? '1 file failed to upload. Use Retry next to the file.'
                : `${failed} files failed to upload. Use Retry on each failed file.`
            );
          }
        }
      } catch {
        toast.error('Upload failed. Please try again.');
        setUploadedFiles((prev) =>
          prev.map((f) =>
            targets.some((t) => t.id === f.id) && f.status !== 'completed'
              ? { ...f, status: 'error' as const, errorMessage: 'Network error' }
              : f
          )
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [eventId, getMeta, onAllCompleted]
  );

  const hasPendingOrFailed = uploadedFiles.some(
    (f) => f.status === 'pending' || f.status === 'error'
  );
  const hasFailed = uploadedFiles.some((f) => f.status === 'error');

  return {
    uploadedFiles,
    isSubmitting,
    isDragActive,
    policyApiError,
    setPolicyApiError,
    clearPolicyError,
    handleFileSelect,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    removeFile,
    runSequentialUploads,
    hasPendingOrFailed,
    hasFailed,
  };
}
