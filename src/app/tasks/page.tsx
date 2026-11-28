import React, { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { TasksWorkspace } from '@/ui/tasks/TasksWorkspace';

export default function TasksPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </div>
      }
    >
      <TasksWorkspace />
    </Suspense>
  );
}
