package backend

import (
	"context"
	"fmt"
	"net/url"
	"sort"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

var systemDBs = map[string]bool{"admin": true, "local": true, "config": true}

// ConnectMongo creates and verifies a MongoDB connection.
// If dbName is empty, it is extracted from the URI path.
func ConnectMongo(uri, dbName string) (*mongo.Client, string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	clientOpts := options.Client().
		ApplyURI(uri).
		SetServerSelectionTimeout(5 * time.Second)

	client, err := mongo.Connect(ctx, clientOpts)
	if err != nil {
		return nil, "", fmt.Errorf("connect: %w", err)
	}

	if err := client.Ping(ctx, nil); err != nil {
		_ = client.Disconnect(context.Background())
		return nil, "", fmt.Errorf("ping failed: %w", err)
	}

	if dbName == "" {
		dbName = extractDBFromURI(uri)
	}
	if dbName == "" {
		// Pick the first non-system database
		dbs, err := client.ListDatabaseNames(ctx, bson.D{})
		if err == nil {
			for _, d := range dbs {
				if !systemDBs[d] {
					dbName = d
					break
				}
			}
		}
	}

	return client, dbName, nil
}

func extractDBFromURI(uri string) string {
	u, err := url.Parse(uri)
	if err != nil {
		return ""
	}
	path := strings.TrimPrefix(u.Path, "/")
	if idx := strings.Index(path, "?"); idx != -1 {
		path = path[:idx]
	}
	return strings.TrimSpace(path)
}

// ListDatabases returns all database names, system DBs last.
func ListDatabases(client *mongo.Client) ([]string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	names, err := client.ListDatabaseNames(ctx, bson.D{})
	if err != nil {
		return nil, err
	}

	var user, sys []string
	for _, n := range names {
		if systemDBs[n] {
			sys = append(sys, n)
		} else {
			user = append(user, n)
		}
	}
	sort.Strings(user)
	sort.Strings(sys)
	return append(user, sys...), nil
}

// ListCollections returns sorted collection names for a database.
func ListCollections(db *mongo.Database) ([]string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	names, err := db.ListCollectionNames(ctx, bson.D{})
	if err != nil {
		return nil, err
	}
	sort.Strings(names)
	return names, nil
}

// SampleDocuments returns up to n documents from a collection as plain maps.
func SampleDocuments(db *mongo.Database, collection string, n int) ([]map[string]interface{}, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	col := db.Collection(collection)
	opts := options.Find().SetLimit(int64(n))
	cursor, err := col.Find(ctx, bson.D{}, opts)
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)

	var results []map[string]interface{}
	for cursor.Next(ctx) {
		var doc map[string]interface{}
		if err := cursor.Decode(&doc); err == nil {
			sanitizeDoc(doc)
			results = append(results, doc)
		}
	}
	return results, cursor.Err()
}

// sanitizeDoc converts BSON ObjectID and other special types to strings.
func sanitizeDoc(doc map[string]interface{}) {
	for k, v := range doc {
		switch val := v.(type) {
		case map[string]interface{}:
			sanitizeDoc(val)
		case []interface{}:
			for i, item := range val {
				if m, ok := item.(map[string]interface{}); ok {
					sanitizeDoc(m)
					val[i] = m
				}
			}
		default:
			doc[k] = fmt.Sprintf("%v", val)
		}
	}
}
