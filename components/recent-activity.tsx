"use client";

import { Badge } from '@/components/ui/badge';
import type { LucideIcon } from 'lucide-react';
import {
  Upload,
  Download,
  CreditCard,
  Eye,
  Users,
  Calendar,
} from 'lucide-react';

export interface ActivityItem {
  id: string;
  type: string;
  message: string;
  time: string;
  icon: LucideIcon;
  color?: string;
}

const defaultActivities: ActivityItem[] = [
  {
    id: '1',
    type: 'upload',
    message: 'No recent activity yet',
    time: '—',
    icon: Upload,
  },
];

export interface RecentActivityProps {
  /** When provided, shows real activity; otherwise shows placeholder. */
  activities?: ActivityItem[] | null;
}

export function RecentActivity({ activities: propActivities }: RecentActivityProps = {}) {
  const activities = (propActivities && propActivities.length > 0) ? propActivities : defaultActivities;

  return (
    <div className="space-y-4">
      {activities.map((activity) => (
        <div
          key={activity.id}
          className="flex items-start gap-3 p-3 border rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
        >
          <div className="w-8 h-8 rounded-full bg-gradient-to-r from-purple-500 to-cyan-500 flex items-center justify-center flex-shrink-0">
            <activity.icon className="w-4 h-4 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium">{activity.message}</p>
            <p className="text-xs text-gray-500">{activity.time}</p>
          </div>
          <Badge variant="outline" className="text-xs">
            {activity.type}
          </Badge>
        </div>
      ))}
    </div>
  );
}