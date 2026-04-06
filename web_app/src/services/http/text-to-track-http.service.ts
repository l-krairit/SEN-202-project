import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { HttpClient } from '@angular/common/http';

@Injectable({
  providedIn: 'root'
})
export class TextToTrackHttpService {
  private baseUrl = `${environment.apiHost}/v1/text-to-track`;

  constructor(private http: HttpClient) { }

  /*
  GET /v1/text - to - track / items ? lang = en | th
  X - Client - Secret: { secret }

  // Response
  {
    "language": "en",
      "items": [
        {
          "id": 1,
          "title": "Amazing Discovery",
          "image_relpath": "images/ttt_1_v1.jpg"
        },
        {
          "id": 2,
          "title": "Science Breakthrough",
          "image_relpath": "images/ttt_2_v1.jpg"
        }
        // ... all items (no pagination)
      ]
  }
    */
  getAllItems(lang: string) {
    return this.http.get(`${this.baseUrl}/items?lang=${lang}`);
  }

  /* GET /v1/text-to-track/items/{id}?lang=en|th
  X-Client-Secret: {secret}

  // Response
  {
    "id": 1,
    "title": "Amazing Discovery",
    "description": "Full description text...",
    "image_relpath": "images/ttt_1_v1.jpg",
    "source_url": "https://example.com/source",
    "language": "en"
  }
  */

  getItemById(id: number, lang: string) {
    return this.http.get(`${this.baseUrl}/items/${id}?lang=${lang}`);
  }

}