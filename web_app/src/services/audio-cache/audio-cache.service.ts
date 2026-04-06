// services/audio-cache.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class AudioCacheService {
  private cachedAudio = new Map<string, string>(); // Map of relpath -> blob URL

  constructor(private http: HttpClient) { }

  async getAudioUrl(audioRelpath: string): Promise<string> {
    // Check if already cached in memory
    if (this.cachedAudio.has(audioRelpath)) {
      return this.cachedAudio.get(audioRelpath)!;
    }

    // Download the audio file
    const fullUrl = `${environment.apiHost}/static/${audioRelpath}`;
    console.log(fullUrl);

    try {
      const blob = await this.http.get(fullUrl, {
        responseType: 'blob'
      }).toPromise();

      // Create a blob URL for the audio
      const blobUrl = URL.createObjectURL(blob!);

      // Cache it
      this.cachedAudio.set(audioRelpath, blobUrl);

      return blobUrl;
    } catch (error) {
      console.error('Failed to load audio:', error);
      throw error;
    }
  }

  // Clean up blob URLs when component is destroyed
  cleanup() {
    this.cachedAudio.forEach(url => URL.revokeObjectURL(url));
    this.cachedAudio.clear();
  }
}