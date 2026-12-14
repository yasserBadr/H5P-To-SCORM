export default function PreviewPlayer({ jobId }: { jobId: string }) {
  // The preview route also sends a CSP sandbox header; the attribute keeps the
  // uploaded package isolated from this page even if the header were dropped.
  return (
    <iframe
      title="مشغّل H5P"
      src={`/api/preview/${jobId}`}
      sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation"
      allow="fullscreen; autoplay"
      allowFullScreen
      style={{ display: "block", width: "100%", minHeight: 640, border: 0, borderRadius: 12, background: "#fff" }}
    />
  );
}
