import { v2 as cloudinary, UploadApiResponse } from 'cloudinary'

// Configure Cloudinary using server-side or public environment variables
cloudinary.config({
  cloud_name:
    process.env.CLOUDINARY_CLOUD_NAME ||
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
})

export interface CloudinaryUploadOptions {
  folder?: string
  tags?: string[]
  publicId?: string
}

export async function uploadToCloudinary(
  buffer: Buffer,
  options: CloudinaryUploadOptions = {}
): Promise<UploadApiResponse> {
  const folder = options.folder ? `crazilo/${options.folder}` : 'crazilo/general'

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        public_id: options.publicId,
        tags: options.tags || ['crazilo', 'store'],
      },
      (error, result) => {
        if (error) {
          console.error('[Cloudinary Upload Error]', error)
          reject(error)
        } else if (!result) {
          reject(new Error('Cloudinary upload returned an empty response.'))
        } else {
          resolve(result)
        }
      }
    )

    uploadStream.end(buffer)
  })
}

export function isCloudinaryConfigured(): boolean {
  const cloudName =
    process.env.CLOUDINARY_CLOUD_NAME ||
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
  const apiKey = process.env.CLOUDINARY_API_KEY
  const apiSecret = process.env.CLOUDINARY_API_SECRET
  return Boolean(cloudName && apiKey && apiSecret)
}

/**
 * Extracts the Cloudinary public_id from a Cloudinary delivery URL.
 * Returns null if the URL is not a Cloudinary URL.
 */
export function extractCloudinaryPublicId(url: string): string | null {
  if (!url || typeof url !== 'string') return null

  try {
    const parsed = new URL(url.trim())
    if (
      parsed.hostname !== 'res.cloudinary.com' &&
      !parsed.hostname.endsWith('.cloudinary.com')
    ) {
      return null
    }

    const segments = parsed.pathname.split('/').filter(Boolean)
    const uploadIndex = segments.findIndex((seg) => seg === 'upload')
    if (uploadIndex === -1 || uploadIndex >= segments.length - 1) {
      return null
    }

    let assetSegments = segments.slice(uploadIndex + 1)

    // If a version segment (e.g. v1723456789) is present, everything after it is the public_id
    const versionIndex = assetSegments.findIndex((seg) => /^v\d+$/.test(seg))
    if (versionIndex !== -1) {
      assetSegments = assetSegments.slice(versionIndex + 1)
    } else {
      // Otherwise skip leading transformation segments (e.g. f_auto,q_auto or w_800)
      while (
        assetSegments.length > 1 &&
        (assetSegments[0].includes(',') ||
          /^[a-z]{1,2}_[^/]+$/.test(assetSegments[0]))
      ) {
        assetSegments = assetSegments.slice(1)
      }
    }

    if (assetSegments.length === 0) return null

    const joined = decodeURIComponent(assetSegments.join('/'))
    // Strip the final file extension (e.g. .jpg, .webp, .png)
    const publicId = joined.replace(/\.[^/.]+$/, '')
    return publicId || null
  } catch {
    return null
  }
}

export interface CloudinaryDeleteResult {
  deleted: boolean
  skipped?: boolean
  publicId?: string | null
  result?: string
  error?: string
}

/**
 * Deletes an image from Cloudinary by either its full Cloudinary URL or its public_id.
 * Non-Cloudinary URLs are safely skipped.
 */
export async function deleteFromCloudinary(
  urlOrPublicId: string
): Promise<CloudinaryDeleteResult> {
  if (!urlOrPublicId || typeof urlOrPublicId !== 'string') {
    return { deleted: false, skipped: true, publicId: null }
  }

  const trimmed = urlOrPublicId.trim()
  const isUrl = /^https?:\/\//i.test(trimmed)
  const publicId = isUrl ? extractCloudinaryPublicId(trimmed) : trimmed

  if (!publicId) {
    return { deleted: false, skipped: true, publicId: null }
  }

  if (!isCloudinaryConfigured()) {
    console.warn(
      '[Cloudinary Delete] Skipping delete because Cloudinary credentials are not configured:',
      publicId
    )
    return {
      deleted: false,
      skipped: true,
      publicId,
      error: 'Cloudinary credentials are not configured on the server.',
    }
  }

  try {
    const response = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    })

    const deleted = response?.result === 'ok' || response?.result === 'not found'
    if (!deleted) {
      console.warn('[Cloudinary Delete] Unexpected response:', {
        publicId,
        response,
      })
    }

    return {
      deleted,
      publicId,
      result: response?.result,
    }
  } catch (error: any) {
    console.error('[Cloudinary Delete Error]', { publicId, error })
    return {
      deleted: false,
      publicId,
      error: error?.message || 'Failed to delete image from Cloudinary.',
    }
  }
}

/**
 * Best-effort deletion of multiple Cloudinary image URLs or public IDs.
 * Safely ignores null/undefined/non-Cloudinary URLs and never throws.
 */
export async function deleteMultipleFromCloudinary(
  urlsOrPublicIds: (string | null | undefined)[]
): Promise<CloudinaryDeleteResult[]> {
  const uniqueItems = Array.from(
    new Set(
      urlsOrPublicIds
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    )
  )

  if (uniqueItems.length === 0) return []

  const settled = await Promise.allSettled(
    uniqueItems.map((item) => deleteFromCloudinary(item))
  )

  return settled.map((res) =>
    res.status === 'fulfilled'
      ? res.value
      : { deleted: false, error: res.reason?.message || 'Delete failed' }
  )
}

export { cloudinary }
