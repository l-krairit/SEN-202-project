import { Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { HttpClient } from '@angular/common/http';

@Injectable({
  providedIn: 'root'
})
export class AdminHttpService {
  private baseUrl = `${environment.apiHost}/v1/admin`;

  constructor(private http: HttpClient) { }


  // GET /v1/admin/voices
  getVoices() {
    return this.http.get(`${this.baseUrl}/voices`);
  }
    
  /* POST /v1/admin/voices
  Content-Type: multipart/form-data
  FormData: name_en, name_th, decoy_en_1-4, decoy_th_1-4, audio file 
 */

  addVoice(data: FormData) {
    return this.http.post(`${this.baseUrl}/voices`, data);
  }

  /* PUT /v1/admin/voices/{id}
  Body: name_en, name_th, decoys, is_active
  */
  editVoice(voiceId: string, data: any) {
    return this.http.put(`${this.baseUrl}/voices/${voiceId}`, data);
  }

  // POST /v1/admin/voices/{id}/audio
  
  updateVoiceAudio(voiceId: string, data: FormData) {
    return this.http.post(`${this.baseUrl}/voices/${voiceId}/audio`, data);
  }

  // DELETE /v1/admin/voices/{id}
  deleteVoice(voiceId: string) {
    return this.http.delete(`${this.baseUrl}/voices/${voiceId}`);
  }

  //GET /v1/admin / ttt / items
  getFolders() {
    return this.http.get(`${this.baseUrl}/ttt/items`);
  }
  

  // POST /v1/admin / ttt / items
  // FormData: title_en, title_th, description_en, description_th, source_url, image
  createFolder(data: FormData) {
    return this.http.post(`${this.baseUrl}/ttt/items`, data);
  }

  // PUT /v1/admin/ttt/items/{id}
  editFolder(itemId: string, data: any) {
    return this.http.put(`${this.baseUrl}/ttt/items/${itemId}`, data);
  }

  // POST /v1/admin/ttt/items/{id}/image
  updateFolderImage(itemId: string, data: FormData) {
    return this.http.post(`${this.baseUrl}/ttt/items/${itemId}/image`, data);
  }
  
  // DELETE /v1/admin/ttt/items/{id}
  deleteFolder(itemId: string) {
    return this.http.delete(`${this.baseUrl}/ttt/items/${itemId}`);
  }
}

