// info-page.component.ts
import { Component, computed, signal, OnInit, OnDestroy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { TextToTrackLanguageService } from '../../../services/text-to-track-language/services/text-to-track-language.service';
import { TextToTrackLanguageComponent } from '../../../services/text-to-track-language/services/text-to-track-language.component';
import { TextToTrackHttpService } from '../../../services/http/text-to-track-http.service';
import { Subject, takeUntil } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ImageCacheService } from '../../../services/image-cache/image-cache.service'; // <-- add

interface Item {
  id: number;
  title: string;
  description: string;
  image_relpath: string;
  source_url?: string;
  language: string;
}

@Component({
  selector: 'app-info-page',
  standalone: true,
  imports: [CommonModule, TextToTrackLanguageComponent],
  templateUrl: './info-page.component.html',
  styleUrl: './info-page.component.css'
})
export class InfoPageComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private itemId = signal<number>(-1);
  private itemData = signal<Item | null>(null);

  // image load state
  private imageLoadError = signal<boolean>(false);
  private displayUrl = signal<string>('');          // <-- add
  private imageLoading = signal<boolean>(false);

  // Loading state
  isLoading = signal<boolean>(true);
  hasError = signal<boolean>(false);
  private fromPage = signal<number | null>(null);

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    public lang: TextToTrackLanguageService,
    private tttHttp: TextToTrackHttpService,
    private imageCache: ImageCacheService           // <-- add
  ) {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.itemId.set(isNaN(id) ? -1 : id);

    const pageParam = this.route.snapshot.queryParamMap.get('page');
    this.fromPage.set(pageParam ? Number(pageParam) : null);
  }

  ngOnInit(): void {
    this.loadItem();
    this.lang.lang$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.loadItem());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    // optional: don’t clean the whole cache here if you want reuse across items
    // this.imageCache.cleanup();
  }

  private storageKey(id: number, lang: string) {
    return `tttItem:${id}:${lang}`;
  }

  private saveToStorage(item: Item) {
    try { localStorage.setItem(this.storageKey(item.id, item.language), JSON.stringify(item)); } catch { }
  }

  private getFromStorage(id: number, lang: string): Item | null {
    try {
      const raw = localStorage.getItem(this.storageKey(id, lang));
      return raw ? (JSON.parse(raw) as Item) : null;
    } catch { return null; }
  }

  private loadItem(): void {
    const id = this.itemId();
    if (id === -1) {
      this.hasError.set(true);
      this.isLoading.set(false);
      return;
    }

    this.isLoading.set(true);
    this.hasError.set(false);
    this.imageLoadError.set(false);
    this.displayUrl.set('');                      // reset

    const currentLang = this.lang.lang;

    const current = this.itemData();
    if (current && current.id === id && current.language === currentLang) {
      this.isLoading.set(false);
      this.loadImageFor(current);                 // <-- ensure image for current
      return;
    }

    const cached = this.getFromStorage(id, currentLang);
    if (cached) {
      this.itemData.set(cached);
      this.isLoading.set(false);
      this.loadImageFor(cached);                  // <-- image from cache/network
      this.fetchAndUpdate(id, currentLang, /*silent*/ true);
      return;
    }

    this.fetchAndUpdate(id, currentLang, /*silent*/ false);
  }

  private fetchAndUpdate(id: number, lang: string, silent: boolean) {
    if (!silent) this.isLoading.set(true);

    this.tttHttp.getItemById(id, lang).subscribe({
      next: (response: any) => {
        const item = response as Item;
        this.itemData.set(item);
        this.saveToStorage(item);
        this.loadImageFor(item);                  // <-- load image when fresh data arrives
        if (!silent) this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Error loading item', err);
        if (!silent) {
          this.hasError.set(true);
          this.isLoading.set(false);
        }
      }
    });
  }

  // ---------- image helpers ----------
  private loadImageFor(item: Item): void {
    if (!item?.image_relpath) {
      this.displayUrl.set('');
      this.imageLoading.set(false);
      return;
    }

    this.imageLoading.set(true);

    this.imageCache.getImageUrl(item.image_relpath)
      .then(blobUrl => {
        this.displayUrl.set(blobUrl);
        this.imageLoadError.set(false);
        this.imageLoading.set(false);
      })
      .catch(err => {
        console.error('Image cache failed:', err);
        // Fallback to server URL
        this.displayUrl.set(`${environment.apiHost}/static/${item.image_relpath}`);
        this.imageLoading.set(false);
      });
  }

  item = computed(() => this.itemData());

  // (Optional) keep as server fallback reference; not used by template anymore
  imageUrl = computed(() => {
    const item = this.item();
    if (!item?.image_relpath || this.imageLoadError()) return '';
    return `${environment.apiHost}/static/${item.image_relpath}`;
  });

  name = computed(() => this.item()?.title ?? '');
  desc = computed(() => this.item()?.description ?? '');
  sourceUrl = computed(() => this.item()?.source_url);

  onImageError() {
    this.imageLoadError.set(true);
    // show a local placeholder if you want:
    // this.displayUrl.set('assets/images/text_to_track/img-fallback.svg');
  }

  navigateToDirectory() {
    const targetPage = this.fromPage() ?? 1;
    this.router.navigate(['/directory'], { queryParams: { page: targetPage } });
  }

  navigateToQR() {
    const source = this.sourceUrl();
    if (!source) {
      console.warn('No source_url available for this item');
      return;
    }
    this.router.navigate(['/qr'], {
      queryParams: { link: source, fromId: this.itemId(), page: this.fromPage() ?? 1 }
    });
  }

  // Expose for template binding
  imgSrc = computed(() => this.displayUrl());
}
