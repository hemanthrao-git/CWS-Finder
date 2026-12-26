export async function readIngestFile(file: File | undefined, {
  setOriginalName, setIngestResult, setType, setFrames, setExtractedText,
}: {
  setOriginalName: (value: string) => void;
  setIngestResult: (value: null) => void;
  setType: (value: 'photo' | 'video' | 'document') => void;
  setFrames: (value: { mimeType: string; data: string; label: string }[]) => void;
  setExtractedText: (value: string) => void;
}) {
    if (!file) return;
    setOriginalName(file.name);
    setIngestResult(null);

    if (file.type.startsWith('video/')) {
      setType('video');
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.playsInline = true;

      await new Promise<void>((resolve) => {
        video.onloadedmetadata = () => resolve();
      });

      const duration = Math.max(video.duration || 4, 1);
      const frameCount = 4; // 3-5 representative keyframes
      const captured: { mimeType: string; data: string; label: string }[] = [];
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');

      for (let i = 0; i < frameCount; i++) {
        const targetSec = ((i + 0.5) / frameCount) * duration;
        video.currentTime = targetSec;
        await new Promise<void>((resolve) => {
          video.onseeked = () => resolve();
        });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          captured.push({
            mimeType: 'image/jpeg',
            data: dataUrl.split(',')[1],
            label: `00:${String(Math.floor(targetSec)).padStart(2, '0')}`,
          });
        }
      }
      URL.revokeObjectURL(url);
      setFrames(captured);
    } else if (file.type.startsWith('image/')) {
      setType('photo');
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        setFrames([
          {
            mimeType: file.type || 'image/jpeg',
            data: res.split(',')[1] || '',
            label: 'Primary photo',
          },
        ]);
      };
      reader.readAsDataURL(file);
    } else {
      setType('document');
      setFrames([]);
      const text = await file.text();
      setExtractedText(text.slice(0, 4000));
    }
  }

