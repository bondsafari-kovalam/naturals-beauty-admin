import 'server-only'
import type { AdminSession } from '@/lib/dal'

/** Course titles (published or not) offered as "Course completed" suggestions; an empty list if courses can't be read. */
export async function loadCourseTitles(supabase: AdminSession['supabase']) {
  const { data } = await supabase.from('courses').select('title').order('sort_order').order('title')
  return [...new Set((data ?? []).map((row) => String(row.title)))]
}
