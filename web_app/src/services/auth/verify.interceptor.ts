import { Injectable } from '@angular/core';
import {
  HttpRequest,
  HttpHandler,
  HttpEvent,
  HttpInterceptor,
  HttpErrorResponse
} from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';


@Injectable()
export class VerifyInterceptor implements HttpInterceptor {
  constructor(private router: Router) { }

  intercept(request: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    console.log('🔍 Interceptor triggered!', request.url);
    console.log('🔑 Client Secret:', environment.clientSecret);
    let modifiedRequest = request;

    // Check if the request is for admin routes
    if (request.url.includes('/admin')) {
      // Use admin secret for admin routes
      modifiedRequest = request.clone({
        setHeaders: {
          'X-Admin-Secret': environment.adminSecret
        }
      });
    } else {
      // Use client secret for all other routes
      modifiedRequest = request.clone({
        setHeaders: {
          'X-Client-Secret': environment.clientSecret
        }
      });
    }

    console.log('Headers being sent:', modifiedRequest.headers.keys());


    // Handle the request and potential 401 errors
    return next.handle(modifiedRequest).pipe(tap({
      error: (error: HttpErrorResponse) => {
        if (error.status === 401) {
          this.router.navigate(['/landing']);
          alert("Sorry! Something went wrong. Please try again!");
        }
      }
    }));
  }
}