import { NextRequest, NextResponse } from 'next/server'
import {
  uploadToCloudinary,
  deleteFromCloudinary,
  deleteMultipleFromCloudinary,
  isCloudinaryConfigured,
} from '@/lib/cloudinary/server'
import { requireAdmin } from '@/app/admin/actions'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const folder = (formData.get('folder') as string) || 'general'

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No file provided in the request.' },
        { status: 400 }
      )
    }

    // Check Cloudinary credentials
    const cloudName =
      process.env.CLOUDINARY_CLOUD_NAME ||
      process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
    const apiKey = process.env.CLOUDINARY_API_KEY
    const apiSecret = process.env.CLOUDINARY_API_SECRET

    if (!cloudName || !apiKey || !apiSecret) {
      console.error('[Cloudinary Upload] Missing environment variables:', {
        cloudName: !!cloudName,
        apiKey: !!apiKey,
        apiSecret: !!apiSecret,
      })
      return NextResponse.json(
        {
          success: false,
          error:
            'Cloudinary credentials are not configured on the server. Please check .env.local',
        },
        { status: 500 }
      )
    }

    // Convert file to ArrayBuffer then Buffer
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // Upload to Cloudinary
    const result = await uploadToCloudinary(buffer, {
      folder,
      tags: ['crazilo', folder],
    })

    return NextResponse.json({
      success: true,
      url: result.secure_url,
      public_id: result.public_id,
      width: result.width,
      height: result.height,
      format: result.format,
      bytes: result.bytes,
    })
  } catch (error: any) {
    console.error('[API /api/upload error]:', error)
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Image upload to Cloudinary failed.',
      },
      { status: 500 }
    )
  }
}

export async function DELETE(req: NextRequest) {
  try {
    try {
      await requireAdmin()
    } catch (authError: any) {
      const status = authError?.message?.startsWith('Forbidden') ? 403 : 401
      return NextResponse.json(
        { success: false, error: authError?.message || 'Unauthorized' },
        { status }
      )
    }

    const body = await req.json().catch(() => null)
    const url = typeof body?.url === 'string' ? body.url.trim() : ''
    const publicId =
      typeof body?.public_id === 'string' ? body.public_id.trim() : ''
    const urls = Array.isArray(body?.urls)
      ? body.urls.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
      : []

    if (!url && !publicId && urls.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Provide url, public_id, or urls in the request body.',
        },
        { status: 400 }
      )
    }

    if (!isCloudinaryConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Cloudinary credentials are not configured on the server. Please check .env.local',
        },
        { status: 500 }
      )
    }

    if (urls.length > 0) {
      const results = await deleteMultipleFromCloudinary(urls)
      return NextResponse.json({
        success: true,
        results,
      })
    }

    const result = await deleteFromCloudinary(publicId || url)
    if (!result.deleted && !result.skipped) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || 'Failed to delete image from Cloudinary.',
          public_id: result.publicId,
          result: result.result,
        },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      deleted: result.deleted,
      skipped: Boolean(result.skipped),
      public_id: result.publicId,
      result: result.result,
    })
  } catch (error: any) {
    console.error('[API DELETE /api/upload error]:', error)
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Image delete from Cloudinary failed.',
      },
      { status: 500 }
    )
  }
}
