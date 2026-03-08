"use client";

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Search, Filter, Users, Calendar, ImageIcon, Eye } from 'lucide-react';
import { AdminLayout } from '@/components/admin-layout';
import type { FaceRecord } from '@/lib/mock-data';
import { MOCK_FACES, ORGANIZER_EVENTS } from '@/lib/mock-data';

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function AdminFacesPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('all');
  const [selectedFace, setSelectedFace] = useState<FaceRecord | null>(null);

  const filteredFaces = MOCK_FACES.filter((face) => {
    const matchesSearch =
      face.eventName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      face.mediaFilename.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesEvent = selectedEvent === 'all' || face.eventId === selectedEvent;
    return matchesSearch && matchesEvent;
  });

  const mediaWithFacesCount = new Set(MOCK_FACES.map((f) => f.mediaId)).size;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Face Library</h1>
          <p className="text-gray-600 dark:text-gray-300">
            Detected faces across events and media
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Filter className="w-5 h-5" />
              Filters
            </CardTitle>
            <CardDescription>
              Filter by event or search by event/media name
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                <Input
                  placeholder="Search by event or media..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={selectedEvent} onValueChange={setSelectedEvent}>
                <SelectTrigger className="w-full sm:w-48">
                  <SelectValue placeholder="Select event" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Events</SelectItem>
                  {ORGANIZER_EVENTS.map((event) => (
                    <SelectItem key={event.id} value={event.id}>
                      {event.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4 text-center">
              <Users className="w-8 h-8 mx-auto mb-2 text-purple-500" />
              <div className="text-2xl font-bold">{MOCK_FACES.length}</div>
              <div className="text-sm text-gray-500">Total Faces</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <ImageIcon className="w-8 h-8 mx-auto mb-2 text-blue-500" />
              <div className="text-2xl font-bold">{mediaWithFacesCount}</div>
              <div className="text-sm text-gray-500">Media with Faces</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <Calendar className="w-8 h-8 mx-auto mb-2 text-green-500" />
              <div className="text-2xl font-bold">{ORGANIZER_EVENTS.length}</div>
              <div className="text-sm text-gray-500">Events</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Faces ({filteredFaces.length})</CardTitle>
            <CardDescription>
              Browse detected faces and their source media
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {filteredFaces.map((face) => (
                <button
                  key={face.id}
                  type="button"
                  onClick={() => setSelectedFace(face)}
                  className="rounded-lg border overflow-hidden hover:ring-2 hover:ring-purple-500/50 transition-all text-left bg-white dark:bg-gray-800/50"
                >
                  <div className="aspect-square relative bg-gray-100 dark:bg-gray-800">
                    <img
                      src={face.mediaUrl}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                      <Eye className="w-8 h-8 text-white" />
                    </div>
                  </div>
                  <div className="p-2">
                    <p className="text-xs font-medium truncate" title={face.eventName}>
                      {face.eventName}
                    </p>
                    <p className="text-xs text-gray-500 truncate" title={face.mediaFilename}>
                      {face.mediaFilename}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            {filteredFaces.length === 0 && (
              <div className="text-center py-12 text-gray-500 dark:text-gray-400">
                <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p>
                  {searchTerm || selectedEvent !== 'all'
                    ? 'No faces match your filters.'
                    : 'No faces detected yet.'}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={!!selectedFace} onOpenChange={() => setSelectedFace(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Face Details</DialogTitle>
              <DialogDescription>
                Source media and event for this detected face
              </DialogDescription>
            </DialogHeader>
            {selectedFace && (
              <div className="space-y-4">
                <div className="aspect-video rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800">
                  <img
                    src={selectedFace.mediaUrl}
                    alt=""
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-gray-400 shrink-0" />
                    <span><strong>Event:</strong> {selectedFace.eventName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-gray-400 shrink-0" />
                    <span><strong>Media:</strong> {selectedFace.mediaFilename}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Detected:</span>{' '}
                    {formatDate(selectedFace.createdAt)}
                  </div>
                  <div>
                    <span className="text-gray-500">Face ID:</span>{' '}
                    <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1 rounded">
                      {selectedFace.faceId}
                    </code>
                  </div>
                </div>
                <a
                  href={`/admin/media?event=${selectedFace.eventId}`}
                  className="text-sm text-purple-600 dark:text-purple-400 hover:underline"
                >
                  View event media →
                </a>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
}
