import { provideZoneChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AppComponent } from './app.component';
import { routes } from './app.routes';

describe('AppComponent', () => {
  let savedStorage: [string, string][];

  beforeEach(async () => {
    // Root services read localStorage when they are constructed, so clear it first.
    savedStorage = Object.entries({ ...localStorage });
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      // Same providers as app.config.ts
      providers: [
        provideZoneChangeDetection({ eventCoalescing: true }),
        provideRouter(routes),
      ],
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
    savedStorage.forEach(([key, value]) => localStorage.setItem(key, value));
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    expect(fixture.componentInstance).toBeTruthy();
    expect(fixture.componentInstance.title).toEqual('vocab-quiz');
  });

  it('should render the header and the home page at /', async () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(await TestBed.inject(Router).navigateByUrl('/')).toBeTrue();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-header .app-title')?.textContent).toContain('Vocabulary Quiz');
    expect(compiled.querySelector('app-home h1')?.textContent).toContain('Vocabulary Quiz Generator');
    // With no API key stored, the home page starts at the first step.
    expect(compiled.querySelector('app-home h2')?.textContent).toContain('Configure API Settings');
  });
});
