import { NextAuthOptions } from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import { prisma } from "@/lib/prisma"
import bcrypt from "bcryptjs"

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60, // 8 hours in seconds
  },

  pages: {
    signIn: "/login",
  },
    providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },

      async authorize(credentials) {
        // Step 1: Reject immediately if fields are empty
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Email and password are required")
        }

        // Step 2: Sanitise email — trim whitespace and lowercase
        // "David@Gmail.com " and "david@gmail.com" must match
        const email = credentials.email.trim().toLowerCase()
        const password = credentials.password.trim()

        // Step 3: Enforce maximum length before touching the database
        // bcrypt on a 10MB string would freeze your server — this is a
        // real DoS attack vector called a bcrypt bomb
        if (email.length > 255 || password.length > 128) {
          throw new Error("Invalid credentials")
        }

        // Step 4: Look up the user
        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            password: true,
            role: true,
            isActive: true,
          },
        })

        // Step 5: Same error whether user not found OR password wrong
        // Different errors would tell an attacker which emails exist
        if (!user || !user.isActive) {
          throw new Error("Invalid credentials")
        }

        const passwordMatch = await bcrypt.compare(password, user.password)

        if (!passwordMatch) {
          throw new Error("Invalid credentials")
        }

        // Step 6: Return user WITHOUT the password hash
        // This object becomes the JWT token — never include the hash
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      // This runs when the token is first CREATED (on login)
      // and every time it is READ (on each request)
      // We only add extra data when user exists — that is login time
      if (user) {
        token.id = user.id
        token.role = user.role
      }
      return token
    },

    async session({ session, token }) {
      // This runs when a component calls getServerSession()
      // We copy from token into session so your UI can read role and id
      if (session.user) {
        session.user.id = token.id
        session.user.role = token.role
      }
      return session
    },
  },
}