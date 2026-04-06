// directory-page.component.ts
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute } from '@angular/router';
import { TextToTrackLanguageService } from '../../../services/text-to-track-language/services/text-to-track-language.service';
import { TextToTrackLanguageComponent } from '../../../services/text-to-track-language/services/text-to-track-language.component';
import { TextToTrackHttpService } from '../../../services/http/text-to-track-http.service';
import { Subject, takeUntil } from 'rxjs';

interface Folder {
  id: number;
  title: string;
  image_relpath?: string;
}

@Component({
  selector: 'app-directory-page',
  standalone: true,
  imports: [CommonModule, TextToTrackLanguageComponent],
  templateUrl: './directory-page.component.html',
  styleUrls: ['./directory-page.component.css'] // <-- fix: plural + array
})
export class DirectoryPageComponent implements OnInit, OnDestroy {

  constructor(
    private router: Router,
    private route: ActivatedRoute,  
    public lang: TextToTrackLanguageService,
    private tttHttp: TextToTrackHttpService
  ) { }

  private readonly destroy$ = new Subject<void>();

  folders: Folder[] = [];
  currPage = 1;

  ngOnInit() : void {

    this.route.queryParamMap
      .pipe(takeUntil(this.destroy$))
      .subscribe((qp) => {
        const pageParam = Number(qp.get('page') ?? 1);
        this.currPage = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
      });

    const cachedFolders = localStorage.getItem('folders');
    if (cachedFolders) {
      try {
        this.folders = JSON.parse(cachedFolders);
      } catch (e) {
        console.error('Failed to parse folders from localStorage');
      }

      this.loadFolders();
    }
    this.lang.lang$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.loadFolders());
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  loadFolders(): void {
    const currentLang = this.lang.lang; // <-- fix: use existing getter
    this.tttHttp.getAllItems(currentLang).subscribe({
      next: (response: any) => {
        this.folders = response.items || [];
        this.currPage = Math.min(this.currPage, this.totalPages || 1);

        const pages = this.totalPages || 1;
        this.currPage = Math.min(Math.max(this.currPage, 1), pages);

        localStorage.setItem('folders', JSON.stringify(this.folders));
      },
      error: (err) => {
        console.error('Error loading folders', err);
        alert('Could not load Text-To-Track items.');
      }
    });
  }

  moveToPrevPage() {
    if (this.totalPages <= 1) return;
    this.currPage = this.currPage > 1 ? this.currPage - 1 : this.totalPages;
  }

  moveToNextPage() {
    if (this.totalPages <= 1) return;
    this.currPage = this.currPage < this.totalPages ? this.currPage + 1 : 1;
  }

  onFolderClick(folder: Folder): void {
    this.router.navigate(['/info', folder.id], { queryParams: { page: this.currPage } });
  }

  get paginatedFolders(): Folder[] {
    const startIndex = (this.currPage - 1) * 8;
    const endIndex = startIndex + 8;
    return this.folders.slice(startIndex, endIndex);
  }

  get totalPages(): number {
    return Math.ceil(this.folders.length / 8);
  }

  trackByFolderId(index: number, folder: Folder): number {
    return folder.id;
  }
}
