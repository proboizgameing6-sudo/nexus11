from PIL import Image, ImageDraw
def icon(size, path, pad, radius):
    s = 1024
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * radius), fill="black")
    a, b = int(s * pad), int(s * (1 - pad))
    w = int((b - a) * .17)
    # an "N" with "11" as its two uprights
    d.rectangle([a, a, a + w, b], fill="white")
    d.rectangle([b - w, a, b, b], fill="white")
    d.polygon([(a, a), (a + w, a), (b, b), (b - w, b)], fill="white")
    im.resize((size, size), Image.LANCZOS).save(path)
icon(192, "public/icons/icon-192.png", .26, .22)
icon(512, "public/icons/icon-512.png", .26, .22)
icon(512, "public/icons/maskable-512.png", .30, 0)
icon(180, "public/icons/apple-touch-icon.png", .26, 0)
