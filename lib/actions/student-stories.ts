'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getAdminForAction, type AdminSession } from '../dal'
import { revalidatePublicSite } from '../revalidate-site'
import { slugify } from '../blog'
import { STORY_FORM_KEYS, studentStorySchema, type StudentStoryRow } from '../student-stories'
import type { CourseFormState } from './courses'
import type { UploadResult } from './blog'

const NOT_ADMIN = 'Your session has expired or you no longer have admin access. Please sign in again.'
const MISSING_TABLE = 'The student stories table is not set up yet. Run supabase/migrations/016_student_stories.sql (website project) in the Supabase SQL Editor, then try again.'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Photos and logos go to the existing public course-images bucket, under student-stories/.
const BUCKET = 'course-images'
const BUCKET_URL_MARKER = `/storage/v1/object/public/${BUCKET}/`
const IMAGE_EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' }
const IMAGE_COLUMNS = ['student_photo', 'company_logo', 'company_photo'] as const

export async function uploadStoryImage(formData: FormData): Promise<UploadResult> {
  const admin = await getAdminForAction()
  if (!admin) return { error: NOT_ADMIN }
  const file = formData.get('file')
  if (!file || typeof file === 'string') return { error: 'Choose an image to upload.' }
  const extension = IMAGE_EXTENSIONS[file.type]
  if (!extension) return { error: 'Upload a JPG, PNG, WebP or AVIF image.' }
  if (file.size > 5 * 1024 * 1024) return { error: 'Image must be 5 MB or smaller.' }
  const path = `student-stories/${admin.userId}/${crypto.randomUUID()}.${extension}`
  const { error } = await admin.supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false })
  if (error) return { error: `Could not upload image: ${error.message}` }
  return { url: admin.supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl }
}

function bucketPath(url: string | null | undefined) {
  const index = url?.indexOf(BUCKET_URL_MARKER) ?? -1
  return url && index >= 0 ? decodeURIComponent(url.slice(index + BUCKET_URL_MARKER.length).split('?')[0]) : null
}

function imagePaths(row: Partial<Pick<StudentStoryRow, (typeof IMAGE_COLUMNS)[number]>> | null | undefined) {
  return row ? IMAGE_COLUMNS.map((column) => bucketPath(row[column])).filter((path): path is string => Boolean(path)) : []
}

async function removeImages(admin: AdminSession, paths: string[]) {
  // Best effort: a leftover file only costs storage, so a failure here never blocks the save or delete.
  if (paths.length) await admin.supabase.storage.from(BUCKET).remove(paths)
}

// ---------------------------------------------------------------------------
// Create / update
// ---------------------------------------------------------------------------

function snapshot(formData: FormData) {
  const values: Record<string, string> = {}
  for (const key of STORY_FORM_KEYS) values[key] = String(formData.get(key) ?? '')
  values.is_featured = formData.get('is_featured') === 'on' ? 'on' : ''
  return values
}

function validate(formData: FormData): { data: ReturnType<typeof studentStorySchema.parse> } | { state: CourseFormState } {
  const raw: Record<string, unknown> = {}
  for (const key of STORY_FORM_KEYS) raw[key] = String(formData.get(key) ?? '')
  raw.status = raw.status === 'published' ? 'published' : 'draft'
  raw.is_featured = formData.get('is_featured') === 'on'
  // An empty address is filled in from the student's name and the company, like the blog does from the title.
  if (!String(raw.slug).trim()) raw.slug = slugify(`${raw.student_name} ${raw.company_name}`)
  const parsed = studentStorySchema.safeParse(raw)
  if (parsed.success) return { data: parsed.data }
  const fieldErrors: Record<string, string> = {}
  for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? 'form')] ??= issue.message
  return { state: { error: 'Please fix the highlighted fields.', fieldErrors, values: snapshot(formData) } }
}

function databaseError(error: { code?: string; message: string }): CourseFormState {
  if (error.code === 'PGRST205' || error.code === '42P01') return { error: MISSING_TABLE }
  if (error.code === '23505') return { error: 'Another story already uses this page address.', fieldErrors: { slug: 'This address is already taken. Each story needs its own.' } }
  if (error.code === '42501') return { error: 'The database refused this change. Check that your account is in admin_users.' }
  if (error.code === '23514') return { error: 'A value does not meet the database rules (check the links, year and lengths).' }
  return { error: `Could not save the story: ${error.message}` }
}

async function refresh() {
  revalidatePath('/student-stories', 'layout')
  await revalidatePublicSite()
}

export async function createStudentStory(_prev: CourseFormState, formData: FormData): Promise<CourseFormState> {
  const admin = await getAdminForAction()
  if (!admin) return { error: NOT_ADMIN, values: snapshot(formData) }
  const result = validate(formData)
  if ('state' in result) return result.state
  const { data, error } = await admin.supabase.from('student_stories').insert(result.data).select('id').single()
  if (error) return { ...databaseError(error), values: snapshot(formData) }
  await refresh()
  redirect(`/student-stories/${data.id}?saved=${result.data.status === 'published' ? 'created-published' : 'created'}`)
}

export async function updateStudentStory(id: string, _prev: CourseFormState, formData: FormData): Promise<CourseFormState> {
  const admin = await getAdminForAction()
  if (!admin) return { error: NOT_ADMIN, values: snapshot(formData) }
  const result = validate(formData)
  if ('state' in result) return result.state
  const { data: before } = await admin.supabase.from('student_stories').select('student_photo, company_logo, company_photo').eq('id', id).maybeSingle()
  const { data, error } = await admin.supabase.from('student_stories').update(result.data).eq('id', id).select('id')
  if (error) return { ...databaseError(error), values: snapshot(formData) }
  if (!data?.length) return { error: 'This story no longer exists. It may have been deleted.', values: snapshot(formData) }
  // Images that were replaced or removed are no longer used anywhere: delete their files.
  const kept = new Set(imagePaths(result.data))
  await removeImages(admin, imagePaths(before).filter((path) => !kept.has(path)))
  await refresh()
  redirect(`/student-stories/${id}?saved=updated`)
}

// ---------------------------------------------------------------------------
// List actions (publish, feature, delete)
// ---------------------------------------------------------------------------

/** Where to go back to after a list action: the list (keeping its filters) or the story's own page. */
function returnTo(back: string | undefined) {
  return back && back.startsWith('/student-stories') && !back.startsWith('//') ? back : '/student-stories'
}

function withParam(path: string, key: string, value: string) {
  return `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(value)}`
}

export async function setStudentStoryPublished(id: string, publish: boolean, back?: string) {
  const admin = await getAdminForAction()
  if (!admin) redirect('/login')
  if (!UUID.test(id)) redirect(withParam(returnTo(back), 'error', 'Story not found.'))
  const { data, error } = await admin.supabase.from('student_stories').update({ status: publish ? 'published' : 'draft' }).eq('id', id).select('id')
  await refresh()
  if (error) redirect(withParam(returnTo(back), 'error', error.code === 'PGRST205' ? MISSING_TABLE : error.message))
  redirect(withParam(returnTo(back), data?.length ? 'saved' : 'error', data?.length ? (publish ? 'published' : 'unpublished') : 'Story not found.'))
}

export async function setStudentStoryFeatured(id: string, featured: boolean, back?: string) {
  const admin = await getAdminForAction()
  if (!admin) redirect('/login')
  if (!UUID.test(id)) redirect(withParam(returnTo(back), 'error', 'Story not found.'))
  const { data, error } = await admin.supabase.from('student_stories').update({ is_featured: featured }).eq('id', id).select('id')
  await refresh()
  if (error) redirect(withParam(returnTo(back), 'error', error.message))
  redirect(withParam(returnTo(back), data?.length ? 'saved' : 'error', data?.length ? (featured ? 'featured' : 'unfeatured') : 'Story not found.'))
}

export async function deleteStudentStory(id: string) {
  const admin = await getAdminForAction()
  if (!admin) redirect('/login')
  if (!UUID.test(id)) redirect('/student-stories?error=Story%20not%20found')
  const { data, error } = await admin.supabase.from('student_stories').delete().eq('id', id).select('student_photo, company_logo, company_photo')
  if (error) redirect(`/student-stories/${id}?error=${encodeURIComponent(error.message)}`)
  if (data?.[0]) await removeImages(admin, imagePaths(data[0]))
  await refresh()
  redirect(data?.length ? '/student-stories?saved=deleted' : '/student-stories?error=Story%20not%20found%20or%20not%20permitted')
}

// ---------------------------------------------------------------------------
// Page address (slug) check while typing
// ---------------------------------------------------------------------------

export type SlugCheck = { available: boolean; message: string }

export async function checkStudentStorySlug(slug: string, excludeId?: string): Promise<SlugCheck> {
  const admin = await getAdminForAction()
  if (!admin) return { available: false, message: NOT_ADMIN }
  const clean = slugify(slug)
  if (!clean || clean !== slug) return { available: false, message: 'Use lowercase letters, numbers and single hyphens only.' }
  let query = admin.supabase.from('student_stories').select('id').eq('slug', clean).limit(1)
  if (excludeId) query = query.neq('id', excludeId)
  const { data, error } = await query
  if (error) return { available: false, message: error.code === 'PGRST205' ? MISSING_TABLE : `Could not check the address: ${error.message}` }
  return data.length ? { available: false, message: 'Another story already uses this address.' } : { available: true, message: 'This address is available.' }
}
