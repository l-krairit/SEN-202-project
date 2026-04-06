import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgModel } from '@angular/forms';
import { AdminHttpService } from '../../../services/http/admin-http.service';
import { environment } from '../../../environments/environment';

type TabKey = 'gwr' | 'ttt';

interface VoiceCard {
  displayName: string;
  id: string;
  thName: string;
  audioRelPath?: string;
  isActive?: number;
  decoy_en_1?: string;
  decoy_en_2?: string;
  decoy_en_3?: string;
  decoy_en_4?: string;
  decoy_th_1?: string;
  decoy_th_2?: string;
  decoy_th_3?: string;
  decoy_th_4?: string;

}

interface FolderCard {
  title: string;
  id: string;
  thTitle: string;
  thDescription: string;
  enDescription: string;
  musicLink: string;
  imageRelPath?: string;
}

interface FolderForm {
  title: string;
  thTitle: string;
  definitionEn: string;
  definitionTh: string;
  musicLink: string;
  imageFile?: string;
}

interface VoiceForm {
  enName: string;
  thName: string;
  en1: string; en2: string; en3: string; en4: string;
  th1: string; th2: string; th3: string; th4: string;
  audioFile?: File;
}

@Component({
  selector: 'app-admin-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-page.component.html',
  styleUrls: ['./admin-page.component.css']
})

export class AdminPageComponent implements OnInit, OnDestroy{ 
  // ---declaration ---
  activeTab: TabKey = 'gwr';
  voices: any[] = [];
  folders: any[] = [];

  currentlyPlaying: string | null = null;
  currentAudio: HTMLAudioElement | null = null;
  private originalVoice?: VoiceCard | null = null;
  private audioChanged = false;
  existingAudioUrl?: string;
  previewAudioUrl?: string;
  saving = false;

  deletingAudioId: string | null = null;
  deletingFolderId: string | null = null;

  private nonEmpty = (s?: string) => !!s && s.trim().length > 0;
  isMusicLinkValid(): boolean {
    const url = this.tttForm.musicLink?.trim() || '';
    return /^https?:\/\//i.test(url);
  }

  constructor(private adminHttpService: AdminHttpService) { }

  ngOnInit() {
      this.getAllVoices();
      this.getAllFolders();
  }
  

  // --- endpoints for gwr ---
  //#1
  getAllVoices() {
    this.adminHttpService.getVoices().subscribe({
      next: (response: any) => {
        const voicesArray = response.voices || [];

        this.voices = voicesArray.map((item: any) => ({
          ...item,
          id: item.voice_id.toString(),
          displayName: item.name_en,
          thName: item.name_th,
          audioRelPath: item.audio_relpath,
          isActive: item.is_active,
          decoy_en_1: item.decoy_en_1,
          decoy_en_2: item.decoy_en_2,
          decoy_en_3: item.decoy_en_3,
          decoy_en_4: item.decoy_en_4,
          decoy_th_1: item.decoy_th_1,
          decoy_th_2: item.decoy_th_2,
          decoy_th_3: item.decoy_th_3,
          decoy_th_4: item.decoy_th_4
        }));

      
      },
      error: (err: any) => {
        console.error('Error fetching voices:', err);
      }
    });
  }


  //#2 
  testVoice(voiceId: string) {
    if (this.currentlyPlaying === voiceId && this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
      this.currentlyPlaying = null;
      return;
    }

    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
      this.currentlyPlaying = null;
    }

    // Try finding in current in-memory voices first
    let voice: VoiceCard | undefined = this.voices.find(v => v.id === voiceId);

    const rel = voice?.audioRelPath;
    if (!rel) {
      console.error('Voice not found or no audio path available');
      return;
    }

    this.currentlyPlaying = voiceId;
    const audioUrl = `${environment.apiHost}/static/${rel}`;
    console.log('Playing audio from:', audioUrl);

    const audio = new Audio(audioUrl);
    this.currentAudio = audio;

    audio.addEventListener('ended', () => {
      this.currentlyPlaying = null;
      this.currentAudio = null;
    });

    audio.addEventListener('error', () => {
      console.error('Error playing audio:', audioUrl);
      this.currentlyPlaying = null;
      this.currentAudio = null;
    });

    audio.play().catch(err => {
      console.error('Failed to play audio:', err);
      this.currentlyPlaying = null;
      this.currentAudio = null;
    });
  }


  // Add this helper method
  isPlaying(voiceId: string): boolean {
    return this.currentlyPlaying === voiceId;
  }

  // Add this cleanup method
  ngOnDestroy() {
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
    }
  }

  //#3
  async addNewVoice() {
    this.voiceTriedSubmit = true;
    if (!this.voiceValid) return;

    const fd = new FormData();
    fd.append('name_en', this.voiceForm.enName);
    fd.append('name_th', this.voiceForm.thName);
    fd.append('decoy_en_1', this.voiceForm.en1);
    fd.append('decoy_en_2', this.voiceForm.en2);
    fd.append('decoy_en_3', this.voiceForm.en3);
    fd.append('decoy_en_4', this.voiceForm.en4);
    fd.append('decoy_th_1', this.voiceForm.th1);
    fd.append('decoy_th_2', this.voiceForm.th2);
    fd.append('decoy_th_3', this.voiceForm.th3);
    fd.append('decoy_th_4', this.voiceForm.th4);

    if (this.voiceForm.audioFile) {
      fd.append('audio', this.voiceForm.audioFile, this.voiceForm.audioFile.name || 'voice-audio.mp3');
    }

    this.adminHttpService.addVoice(fd).subscribe({
      next: () => { this.getAllVoices(); this.resetVoiceForm(); this.closeVoiceModal(); },
      error: (err) => { console.error('Error adding voice:', err); alert('Upload failed.'); }
    });
  }

  //#4
  //delete in asset
  confirmDeleteVoice(voice: VoiceCard) {
    const ok = window.confirm(
      `Delete voice "${voice.displayName}" (ID: ${voice.id})?\nThis action cannot be undone.`
    );
    if (!ok) return;

    this.deletingAudioId = voice.id;

    if (this.currentlyPlaying === voice.id && this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
      this.currentlyPlaying = null;
    }

    this.adminHttpService.deleteVoice(voice.id).subscribe({
      // 
      next: () => {
        this.voices = this.voices.filter(v => v.id !== voice.id);
        this.deletingAudioId = null;
      },
      error: (err) => {
        console.error('Error deleting voice:', err);
        this.deletingAudioId = null;
        alert('Failed to delete the voice. Please try again.');
      }
    });
  }

  //#5
  updateVoice() {
    if (!this.originalVoice) return;

    this.voiceTriedSubmit = true;
    if (!this.voiceValid) return;

    // Step 1: Update text fields
    const body = {
      name_en: this.voiceForm.enName,
      name_th: this.voiceForm.thName,
      decoy_en_1: this.voiceForm.en1,
      decoy_en_2: this.voiceForm.en2,
      decoy_en_3: this.voiceForm.en3,
      decoy_en_4: this.voiceForm.en4,
      decoy_th_1: this.voiceForm.th1,
      decoy_th_2: this.voiceForm.th2,
      decoy_th_3: this.voiceForm.th3,
      decoy_th_4: this.voiceForm.th4,
      is_active: 1 // or whatever your default is
    };

    this.adminHttpService.editVoice(this.originalVoice.id, body).subscribe({
      next: () => {
        // Step 2: If audio changed, update it
        if (this.voiceForm.audioFile) {
          const fd = new FormData();
          fd.append('audio', this.voiceForm.audioFile, this.voiceForm.audioFile.name || 'voice.mp3');

          this.adminHttpService.updateVoiceAudio(this.originalVoice!.id, fd).subscribe({
            next: () => {
              this.getAllVoices();
              this.resetVoiceForm();
              this.closeVoiceModal();
            },
            error: (err) => {
              console.error('Audio update failed:', err);
              alert('Updated text but failed to update audio');
            }
          });
        } else {
          this.getAllVoices();
          this.resetVoiceForm();
          this.closeVoiceModal();
        }
      },
      error: (err) => {
        console.error('Voice text update failed:', err);
        alert('Failed to update voice');
      }
    });
  }

  // --- endpoints for ttt ---
  //#6 
  getAllFolders() {
    this.adminHttpService.getFolders().subscribe({
      next: (response: any) => {
        console.log('TTT /ttt/items response:', response); // ← verify shape

        // If your API returns { items: [...] }, change to response.items
        const foldersArray = (response.folders ?? response.items ?? []) as any[];

        this.folders = foldersArray.map((item: any) => ({
          id: String(item.item_id ?? item.id),
          title: item.title_en ?? item.title ?? '',
          thTitle: item.title_th ?? '',
          thDescription: item.description_th ?? '',
          enDescription: item.description_en ?? '',
          musicLink: item.source_url ?? item.music_link ?? '',
          imageRelPath: item.image_relpath ?? item.image_rel_path ?? item.image // ← fix casing
        })) as FolderCard[];

      },
      error: (err: any) => {
        console.error('Error fetching folders:', err);
      }
    });
  }

  //#7 
  async addNewFolder() {
    this.tttTriedSubmit = true;               // <-- was voiceTriedSubmit
    if (!this.tttValid) return;

    const fd = new FormData();
    fd.append('title_en', this.tttForm.title);
    fd.append('title_th', this.tttForm.thTitle);
    fd.append('description_en', this.tttForm.definitionEn);
    fd.append('description_th', this.tttForm.definitionTh);
    fd.append('source_url', this.tttForm.musicLink);

    if (this.tttForm.imageFile) {
      fd.append(
        'image',
        this.tttForm.imageFile,
        this.tttForm.imageFile.name || 'folder.jpg'
      );
    }

    this.adminHttpService.createFolder(fd).subscribe({
      next: () => {
        this.getAllFolders();              
        this.resetTttForm();
        this.closeTttModal();
      },
      error: (err) => {
        console.error('Error creating TTT item:', err);
        alert(err?.error?.details || 'Failed to create folder. Please check required fields and try again.');
      }
    });
  }

  //#8
  updateFolder() {
    if (!this.originalFolder) return;

    this.tttTriedSubmit = true;
    if (!this.tttValid) return;

    const body = {
      title_en: this.tttForm.title,
      title_th: this.tttForm.thTitle,
      description_en: this.tttForm.definitionEn,
      description_th: this.tttForm.definitionTh,
      source_url: this.tttForm.musicLink
    };

    this.adminHttpService.editFolder(this.originalFolder.id, body).subscribe({
      next: () => {
        if (this.imageChanged && this.tttForm.imageFile) {
          const fd = new FormData();
          fd.append('image', this.tttForm.imageFile, this.tttForm.imageFile.name || 'folder.jpg');

          this.adminHttpService.updateFolderImage(this.originalFolder!.id, fd).subscribe({
            next: () => {
              this.getAllFolders();
              this.resetTttForm();
              this.closeTttModal();
            },
            error: (err) => {
              console.error('Image update failed:', err);
              alert('Updated text but failed to update image');
            }
          });
        } else {
          this.getAllFolders();
          this.resetTttForm();
          this.closeTttModal();
        }
      },
      error: (err) => {
        console.error('Folder text update failed:', err);
        alert('Failed to update folder');
      }
    });
  }

  //#9
  confirmDeleteFolder(f: FolderCard) {
    const ok = window.confirm(`Delete folder "${f.title}" (ID: ${f.id})? This cannot be undone.`);
    if (!ok) return;

    this.deletingFolderId = f.id;

    this.adminHttpService.deleteFolder(f.id).subscribe({
      next: () => {
        // remove locally
        this.folders = this.folders.filter(x => x.id !== f.id);
        this.deletingFolderId = null;
      },
      error: (err) => {
        console.error('Error deleting folder:', err);
        this.deletingFolderId = null;
        alert('Failed to delete this folder. Please try again.');
      }
    });
  }

  // ===== Text-To-Track (TTT) modal =====
  showTttModal = false;
  tttModalMode: 'edit' | 'add' = 'add';
  tttTriedSubmit = false;

  private originalFolder?: FolderCard | null = null;
  private imageChanged = false;

  existingImageUrl?: string;   // server image preview
  previewImageUrl?: string;    // local selected file preview

  tttForm: {
    title: string;
    thTitle: string;
    definitionEn: string;
    definitionTh: string;
    musicLink: string;
    imageFile?: File;
  } = {
      title: '',
      thTitle: '',
      definitionEn: '',
      definitionTh: '',
      musicLink: '',
      imageFile: undefined
    };

  // Open modal (edit/add) similar to voice modal
  openTttModal(mode: 'edit' | 'add', f?: FolderCard) {
    this.tttModalMode = mode;
    this.tttTriedSubmit = false;

    if (mode === 'edit' && f) {
      this.originalFolder = { ...f };

      this.tttForm = {
        title: f.title ?? '',
        thTitle: f.thTitle ?? '',
        definitionEn: f.enDescription ?? '',
        definitionTh: f.thDescription ?? '',
        musicLink: f.musicLink ?? '',
        imageFile: undefined
      };

      this.existingImageUrl = f.imageRelPath
        ? `${environment.apiHost}/static/${f.imageRelPath}`
        : undefined;
    } else {
      this.originalFolder = null;
      this.tttForm = {
        title: '',
        thTitle: '',
        definitionEn: '',
        definitionTh: '',
        musicLink: '',
        imageFile: undefined
      };
      this.existingImageUrl = undefined;
    }

    this.previewImageUrl = undefined;
    this.imageChanged = false;
    this.showTttModal = true;
  }

  closeTttModal() {
    this.showTttModal = false;
    this.previewImageUrl = undefined;
  }

  onTttImageSelected(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.tttForm.imageFile = file;
      this.previewImageUrl = URL.createObjectURL(file);
      this.imageChanged = true;
    }
  }

  get tttValid(): boolean {
    const f = this.tttForm;
    const base = [f.title, f.thTitle, f.definitionEn, f.definitionTh].every(this.nonEmpty);
    const urlOk = this.isMusicLinkValid();                 // <-- must start with http(s)://
    const needsImage = this.tttModalMode === 'add' ? !!f.imageFile : true;
    return base && urlOk && needsImage;
  }

  private resetTttForm() {
    this.tttForm = {
      title: '',
      thTitle: '',
      definitionEn: '',
      definitionTh: '',
      musicLink: '',
      imageFile: undefined
    };
    this.tttTriedSubmit = false;
    this.originalFolder = null;
    this.previewImageUrl = undefined;
    this.existingImageUrl = undefined;
    this.imageChanged = false;
  }


  // ===== Guess-Who-Read (Voice) modal =====
  showVoiceModal = false;
  voiceModalMode: 'edit' | 'add' = 'add';
  voiceTriedSubmit = false;

  voiceForm: VoiceForm = {
    enName: '',
    thName: '',
    en1: '', en2: '', en3: '', en4: '',
    th1: '', th2: '', th3: '', th4: '',
    audioFile: undefined
  };

  openVoiceModal(mode: 'edit' | 'add', v?: VoiceCard) {
    this.voiceModalMode = mode;
    this.voiceTriedSubmit = false;
    this.existingAudioUrl = v?.audioRelPath ? `${environment.apiHost}/static/${v.audioRelPath}` : undefined;


    if (mode === 'edit' && v) {
      this.originalVoice = { ...v }; // keep snapshot

      this.voiceForm = {
        enName: v.displayName ?? '',
        thName: v.thName ?? '',
        en1: v.decoy_en_1 ?? '',
        en2: v.decoy_en_2 ?? '',
        en3: v.decoy_en_3 ?? '',
        en4: v.decoy_en_4 ?? '',
        th1: v.decoy_th_1 ?? '',
        th2: v.decoy_th_2 ?? '',
        th3: v.decoy_th_3 ?? '',
        th4: v.decoy_th_4 ?? '',
        audioFile: undefined
      };
    } else {
      this.originalVoice = null;
      this.voiceForm = { enName: '', thName: '', en1: '', en2: '', en3: '', en4: '', th1: '', th2: '', th3: '', th4: '', audioFile: undefined };
    }

    this.audioChanged = false;
    this.showVoiceModal = true;
  }

  closeVoiceModal() {
    this.showVoiceModal = false; this.previewAudioUrl = undefined;
}

  onVoiceFileSelected(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.voiceForm.audioFile = file;

      // Generate preview URL
      this.previewAudioUrl = URL.createObjectURL(file);

      this.audioChanged = true;
    }
  }


  get voiceValid(): boolean {
    const v = this.voiceForm;
    const base = [v.enName, v.thName, v.en1, v.en2, v.en3, v.en4, v.th1, v.th2, v.th3, v.th4].every(this.nonEmpty);
    const needsAudio = this.voiceModalMode === 'add' ? !!v.audioFile : true; 
    return base && needsAudio;
  }

  private resetVoiceForm() {
    this.voiceForm = {
      enName: '',
      thName: '',
      en1: '',
      en2: '',
      en3: '',
      en4: '',
      th1: '',
      th2: '',
      th3: '',
      th4: '',
      audioFile: undefined
    };
    this.voiceTriedSubmit = false;
    this.originalVoice = null;
    this.audioChanged = false;
    this.previewAudioUrl = undefined;
  }

}
