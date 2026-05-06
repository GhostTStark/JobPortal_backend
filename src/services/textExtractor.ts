import pdfParse from 'pdf-parse'
import mammoth from 'mammoth'

export async function extractText(buffer: Buffer, filename: string): Promise<string> {
  const ext = filename.split('.').pop()?.toLowerCase()

  if (ext === 'pdf') {
    return extractFromPdf(buffer)
  }

  if (ext === 'docx' || ext === 'doc') {
    return extractFromDocx(buffer)
  }

  throw new Error(`Unsupported file type: .${ext}`)
}

async function extractFromPdf(buffer: Buffer): Promise<string> {
  const data = await pdfParse(buffer)
  const text = data.text?.trim()
  if (!text || text.length < 20) {
    throw new Error(
      'No readable text found in PDF. The file may be image-only or scanned. Please use a text-based PDF or DOCX.'
    )
  }
  return text
}

async function extractFromDocx(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer })
  const text = result.value?.trim()
  if (!text || text.length < 20) {
    throw new Error('No readable text found in the DOCX file.')
  }
  return text
}
