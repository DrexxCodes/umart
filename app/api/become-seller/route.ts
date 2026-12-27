import { NextRequest, NextResponse } from 'next/server';
import { adminDb, adminAuth } from '@/lib/firebase-admin';
import { invalidate, NS } from '@/lib/cache';
import { Timestamp } from 'firebase-admin/firestore';

export async function POST(request: NextRequest) {
  try {
    let uid: string;
    try {
      uid = (await adminAuth.verifyIdToken(request.headers.get('authorization')?.substring(7) ?? '')).uid;
    } catch {
      return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    }
    const { dob, nin } = await request.json();

    if (!dob || !nin) {
      return NextResponse.json(
        { message: 'Missing required fields' },
        { status: 400 }
      );
    }

    const userRef = adminDb.collection('users').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      return NextResponse.json(
        { message: 'User not found' },
        { status: 404 }
      );
    }

    const userData = userDoc.data();

    if (userData?.restrictions?.isCreatorBanned) {
      return NextResponse.json(
        { message: 'You are not eligible to become a seller' },
        { status: 403 }
      );
    }

    await userRef.update({
      'roles.isCreator': true,
      sellerInfo: {
        dob,
        nin,
      },
      updatedAt: Timestamp.now(),
    });

    await invalidate(NS.user(uid));
    const updatedDoc = await userRef.get();

    return NextResponse.json(updatedDoc.data(), { status: 200 });
  } catch (error) {
    console.error('Become seller error:', error);
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 }
    );
  }
}
