import { redirect } from 'next/navigation';

// The old demo posted to a retired quiz API. Use the working assessment builder.
export default function AssessmentEntry() {
  redirect('/personal');
}
