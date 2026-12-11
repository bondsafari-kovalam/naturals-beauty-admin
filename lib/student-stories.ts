import { z } from 'zod'
import { PAGE_LINK_MESSAGE, isPageLink } from './image-url'

// Mirrors public.student_stories (supabase/migrations/016_student_stories.sql in the website project).
export type StoryStatus = 'draft' | 'published'
export type StudentStoryRow = {
  id: string
  slug: string
  student_name: string
  student_photo: string
  course_completed: string | null
  graduation_year: number | null
  student_location: string | null
  company_name: string
  company_logo: string | null
  company_photo: string | null
  job_position: string
  company_location: string
  company_website: string | null
  company_instagram: string | null
  story_title: string | null
  short_description: string | null
  success_story: string | null
  testimonial: string | null
  video_url: string | null
  status: StoryStatus
  is_featured: boolean
  display_order: number | null
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// YouTube links. The admin pastes any normal YouTube link; the original is stored, and the website builds the
// player address from the video ID. Keep in step with lib/student-stories.ts in the website project.
// ---------------------------------------------------------------------------

const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'youtube-nocookie.com']
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

export type YouTubeVideo = { id: string; isShort: boolean }

/** The video in a YouTube watch, youtu.be, Shorts, live or embed link; null for anything else (channels, playlists, other sites). */
export function parseYouTubeUrl(value: string | null | undefined): YouTubeVideo | null {
  if (!value) return null
  let url: URL
  try { url = new URL(value.trim()) } catch { return null }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.toLowerCase()
  if (!YOUTUBE_HOSTS.includes(host)) return null
  const parts = url.pathname.split('/').filter(Boolean)
  let id: string | null = null
  let isShort = false
  if (host === 'youtu.be') id = parts[0] ?? null
  else if (parts[0] === 'watch') id = url.searchParams.get('v')
  else if (parts[0] === 'shorts') { id = parts[1] ?? null; isShort = true }
  else if (['embed', 'live', 'v'].includes(parts[0] ?? '')) id = parts[1] ?? null
  return id && VIDEO_ID.test(id) ? { id, isShort } : null
}

export const YOUTUBE_URL_MESSAGE = 'Paste a link to one YouTube video, e.g. https://www.youtube.com/watch?v=…, https://youtu.be/…, https://www.youtube.com/shorts/… or an embed link.'

export function youtubeEmbedUrl(video: YouTubeVideo) {
  return `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&playsinline=1`
}

// ---------------------------------------------------------------------------
// Form validation: same limits as the database CHECK constraints, so errors show next to the field.
// ---------------------------------------------------------------------------

const optionalText = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters.`).transform((value) => value || null)
const image = (message: string) => z.string().trim().min(1, message)
  .regex(/^(\/|https:\/\/)/, 'Use an uploaded image, a path starting with /, or an https:// link.')
  .refine((value) => !isPageLink(value), PAGE_LINK_MESSAGE)
const optionalImage = z.string().trim().transform((value) => value || null)
  .refine((value) => value === null || /^(\/|https:\/\/)/.test(value), 'Use an uploaded image, a path starting with /, or an https:// link.')
  .refine((value) => !isPageLink(value), PAGE_LINK_MESSAGE)
/** Accepts "example.com" too and stores it as https://example.com. */
const optionalWebsite = z.string().trim().max(300).transform((value) => (value && !/^https?:\/\//i.test(value) ? `https://${value}` : value) || null)
  .refine((value) => { if (!value) return true; try { return new URL(value).hostname.includes('.') } catch { return false } }, 'Enter a website address, e.g. https://example.com.')
/** Accepts a profile link or @handle and stores the full https://www.instagram.com/<handle>/ link. */
const optionalInstagram = z.string().trim().max(300).transform((value) => {
  if (!value) return null
  const handle = value.match(/^@?([A-Za-z0-9._]{1,30})$/)?.[1]
  return handle ? `https://www.instagram.com/${handle}/` : value.replace(/^http:\/\//i, 'https://')
}).refine((value) => value === null || /^https:\/\/(www\.)?instagram\.com\/[^\s]+$/i.test(value), 'Enter an Instagram profile link (https://www.instagram.com/…) or @handle.')

export const studentStorySchema = z.object({
  slug: z.string().trim().toLowerCase().min(1, 'Enter a page address.').max(120)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens only (e.g. anjali-lakme-salon).'),
  student_name: z.string().trim().min(1, 'Enter the student’s name.').max(120),
  student_photo: image('Upload the student’s photo.'),
  course_completed: optionalText(200),
  graduation_year: z.string().trim().transform((value) => (value ? Number(value) : null))
    .refine((value) => value === null || (Number.isInteger(value) && value >= 1990 && value <= 2100), 'Enter a year such as 2024.'),
  student_location: optionalText(120),
  company_name: z.string().trim().min(1, 'Enter the company or salon name.').max(160),
  company_logo: optionalImage,
  company_photo: optionalImage,
  job_position: z.string().trim().min(1, 'Enter the job position.').max(160),
  company_location: z.string().trim().min(1, 'Enter where the company is.').max(160),
  company_website: optionalWebsite,
  company_instagram: optionalInstagram,
  story_title: optionalText(200),
  short_description: optionalText(400),
  success_story: optionalText(12000),
  testimonial: optionalText(2000),
  video_url: z.string().trim().max(300).transform((value) => value || null)
    .refine((value) => value === null || parseYouTubeUrl(value) !== null, YOUTUBE_URL_MESSAGE)
    // Stored as https even if pasted as http (the database only accepts https links).
    .transform((value) => value?.replace(/^http:\/\//i, 'https://') ?? null),
  status: z.enum(['draft', 'published']),
  is_featured: z.boolean(),
  display_order: z.string().trim().transform((value) => (value ? Number(value) : null))
    .refine((value) => value === null || (Number.isInteger(value) && value >= 1 && value <= 100000), 'Use a whole number from 1, or leave empty.'),
})

export type StudentStoryInput = z.infer<typeof studentStorySchema>

export const STORY_FORM_KEYS = [
  'slug', 'student_name', 'student_photo', 'course_completed', 'graduation_year', 'student_location',
  'company_name', 'company_logo', 'company_photo', 'job_position', 'company_location', 'company_website', 'company_instagram',
  'story_title', 'short_description', 'success_story', 'testimonial', 'video_url', 'status', 'display_order',
] as const

export const statusTone = { draft: 'warning', published: 'success' } as const

/** Plain-text story → paragraphs (a blank line starts a new paragraph). */
export function paragraphs(value: string | null | undefined) {
  return (value ?? '').split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
}
