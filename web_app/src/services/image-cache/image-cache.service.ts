import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';

@Injectable({ providedIn: 'root' })
export class ImageCacheService {
  private cachedImages = new Map<string, string>(); // relpath -> blob URL

  constructor(private http: HttpClient) { }

  async getImageUrl(imageRelpath: string): Promise<string> {
    if (this.cachedImages.has(imageRelpath)) {
      return this.cachedImages.get(imageRelpath)!;
    }

    const fullUrl = `${environment.apiHost}/static/${imageRelpath}`;

    try {
      const blob = await this.http.get(fullUrl, { responseType: 'blob' }).toPromise();

      if (!blob) {
        throw new Error('No blob returned from HTTP request');
      }

      const blobUrl = URL.createObjectURL(blob);
      this.cachedImages.set(imageRelpath, blobUrl);
      return blobUrl;
    } catch (error) {
      console.error(`Failed to load image: ${imageRelpath}`, error);
      throw error;
    }
  }

  cleanup(): void {
    this.cachedImages.forEach(url => URL.revokeObjectURL(url));
    this.cachedImages.clear();
  }
}
