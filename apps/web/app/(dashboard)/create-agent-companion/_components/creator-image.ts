const maximumImageBytes = 2 * 1024 * 1024
const supportedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"])

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("无法读取图片，请重新选择 JPG、PNG 或 WebP 图片。"))
    image.src = url
  })
}

export async function validateCompanionImage(file: File) {
  if (!supportedImageTypes.has(file.type)) throw new Error("角色形象仅支持 JPG、PNG 或 WebP 图片。")
  if (file.size <= 0) throw new Error("图片文件为空，请重新选择。")
  if (file.size > maximumImageBytes) throw new Error("图片不能超过 2MB，请压缩后重新上传。")

  const url = URL.createObjectURL(file)
  try {
    const image = await loadImage(url)
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (width < 720 || height < 1080) {
      throw new Error(`图片清晰度不足，至少需要 720 × 1080px，当前为 ${width} × ${height}px。`)
    }
    if (Math.abs(width / height - 2 / 3) > 0.045) {
      throw new Error(`请上传接近 2:3 的竖版角色图，当前尺寸为 ${width} × ${height}px。`)
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error("无法处理生成的图片，请重新生成。"))
    }, "image/jpeg", quality)
  })
}

export async function createCompanionImageFile(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error("无法读取图片生成接口返回的图片。")

  const sourceUrl = URL.createObjectURL(await response.blob())
  try {
    const image = await loadImage(sourceUrl)
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("生成的图片尺寸无效，请重新生成。")

    const canvas = document.createElement("canvas")
    canvas.width = 1024
    canvas.height = 1536
    const context = canvas.getContext("2d")
    if (!context) throw new Error("当前浏览器无法处理生成的图片。")

    const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height)

    let output = await canvasToJpeg(canvas, 0.88)
    if (output.size > maximumImageBytes) output = await canvasToJpeg(canvas, 0.72)
    if (output.size > maximumImageBytes) output = await canvasToJpeg(canvas, 0.55)
    if (output.size > maximumImageBytes) throw new Error("生成的图片仍超过 2MB，请重新生成或压缩后上传。")

    return new File([output], `generated-companion-${Date.now()}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    })
  } finally {
    URL.revokeObjectURL(sourceUrl)
  }
}
