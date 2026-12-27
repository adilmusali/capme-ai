"use client";

import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertCircle,
  Camera,
  CheckCircle,
  Image as ImageIcon,
  Lock,
  Play,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import {
  guestUploadBlockedDescription,
  guestUploadBlockedTitle,
} from '@/lib/guest-upload-policy-ui';
import type { UploadPolicyErrorCode } from '@/lib/upload-policy-codes';
import type {
  GuestUploadPolicyError,
  QueuedUploadFile,
} from '@/hooks/use-guest-upload-queue';

export interface GuestUploadWorkspaceProps {
  uploadedFiles: QueuedUploadFile[];
  isSubmitting: boolean;
  isDragActive: boolean;
  uploadBlocked?: UploadPolicyErrorCode | null;
  policyApiError: GuestUploadPolicyError | null;
  dropzoneTitle?: string;
  onFileSelect: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onDragOver: (event: React.DragEvent) => void;
  onDragLeave: (event: React.DragEvent) => void;
  onDrop: (event: React.DragEvent) => void;
  onRetryFile: (id: string) => void;
  onRemoveFile: (id: string) => void;
}

function getStatusIcon(status: QueuedUploadFile['status']) {
  switch (status) {
    case 'completed':
      return <CheckCircle className="w-5 h-5 text-green-500" />;
    case 'error':
      return <AlertCircle className="w-5 h-5 text-red-500" />;
    default:
      return <Upload className="w-5 h-5 text-blue-500" />;
  }
}

function getStatusColor(status: QueuedUploadFile['status']) {
  switch (status) {
    case 'completed':
      return 'bg-green-500';
    case 'error':
      return 'bg-red-500';
    case 'processing':
      return 'bg-purple-500';
    case 'uploading':
      return 'bg-blue-500';
    default:
      return 'bg-gray-300';
  }
}

export function GuestUploadWorkspace({
  uploadedFiles,
  isSubmitting,
  isDragActive,
  uploadBlocked = null,
  policyApiError,
  dropzoneTitle = 'Drag & drop photos and videos here',
  onFileSelect,
  onDragOver,
  onDragLeave,
  onDrop,
  onRetryFile,
  onRemoveFile,
}: GuestUploadWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-6">
      {policyApiError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{guestUploadBlockedTitle(policyApiError.code)}</AlertTitle>
          <AlertDescription>
            {guestUploadBlockedDescription(policyApiError.code, policyApiError.message)}
          </AlertDescription>
        </Alert>
      )}

      {uploadBlocked && (
        <Alert>
          <Lock className="h-4 w-4" />
          <AlertTitle>{guestUploadBlockedTitle(uploadBlocked)}</AlertTitle>
          <AlertDescription>{guestUploadBlockedDescription(uploadBlocked)}</AlertDescription>
        </Alert>
      )}

      <div
        onDragOver={uploadBlocked ? undefined : onDragOver}
        onDragLeave={uploadBlocked ? undefined : onDragLeave}
        onDrop={uploadBlocked ? (e) => e.preventDefault() : onDrop}
        className={`border-2 border-dashed rounded-lg p-12 text-center transition-colors ${
          uploadBlocked
            ? 'border-muted bg-muted/30 cursor-not-allowed opacity-70'
            : `cursor-pointer ${
                isDragActive
                  ? 'border-purple-400 bg-purple-50 dark:bg-purple-900/20'
                  : 'border-gray-300 hover:border-purple-400 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*"
          onChange={onFileSelect}
          className="hidden"
          aria-label="Choose photos and videos to upload"
        />
        <Camera className="w-12 h-12 mx-auto mb-4 text-gray-400" />
        {isDragActive ? (
          <div>
            <p className="text-lg font-medium text-purple-600">Drop files here</p>
            <p className="text-gray-500">Release to upload</p>
          </div>
        ) : (
          <div>
            <p className="text-lg font-medium mb-2">{dropzoneTitle}</p>
            <p className="text-gray-500 mb-4">or click to browse your files</p>
            <Button
              type="button"
              disabled={!!uploadBlocked}
              onClick={() => {
                if (!uploadBlocked) fileInputRef.current?.click();
              }}
            >
              <Upload className="w-4 h-4 mr-2" />
              Choose Files
            </Button>
          </div>
        )}
      </div>

      {uploadedFiles.length > 0 && (
        <div className="space-y-4">
          <h3 className="font-medium flex items-center gap-2">
            <ImageIcon className="w-4 h-4" />
            Uploaded Files ({uploadedFiles.length})
          </h3>

          <div className="space-y-3">
            {uploadedFiles.map((file) => (
              <div key={file.id} className="flex items-center gap-4 p-4 border rounded-lg">
                <div className="w-16 h-16 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">
                  {file.file.type.startsWith('image/') ? (
                    <img
                      src={file.preview}
                      alt={file.file.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Play className="w-6 h-6 text-gray-400" />
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{file.file.name}</p>
                  <p className="text-sm text-gray-500">
                    {(file.file.size / 1024 / 1024).toFixed(1)} MB
                  </p>
                  {file.errorMessage && file.status === 'error' && (
                    <p className="text-xs text-destructive mt-1">{file.errorMessage}</p>
                  )}

                  {file.status !== 'pending' && file.status !== 'completed' && (
                    <div className="mt-2">
                      <Progress value={file.progress} className="h-2" />
                      <p className="text-xs text-gray-500 mt-1">
                        {file.status === 'uploading'
                          ? 'Uploading...'
                          : file.status === 'processing'
                            ? 'Processing...'
                            : file.status}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {getStatusIcon(file.status)}
                  <Badge variant="secondary" className={`text-white ${getStatusColor(file.status)}`}>
                    {file.status}
                  </Badge>
                  {file.status === 'error' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onRetryFile(file.id)}
                      disabled={isSubmitting}
                    >
                      <RefreshCw className="w-4 h-4 mr-1" />
                      Retry
                    </Button>
                  )}
                  {(file.status === 'pending' || file.status === 'error') && !isSubmitting && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onRemoveFile(file.id)}
                      aria-label={`Remove ${file.file.name}`}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
